using System.Collections.Concurrent;
using System.Diagnostics;

namespace Imperium.Sim;

/// <summary>
/// Runs the simulation on its own thread, a few days ahead of what the screen shows (decision 2026-12-10, option A).
///
/// Why: 1.4.7 runs every monthly system on the first day of the month, so that day costs 3-5x a normal day
/// (up to ~90 ms at year 150). Computed ahead on a separate thread, that cost is absorbed by the queued days and
/// never shows as a stutter; the world plays exactly as in 1.4.7.
///
/// Model:
///  - The sim thread owns the World. Nothing else touches it.
///  - After each day it calls the projector (on the sim thread) and queues a Frame holding the projected view
///    (an immutable, UI-shaped copy: whatever the front end needs to draw that day).
///  - The front end takes one Frame each time its game clock advances a day (SPEEDS days/sec). It never blocks;
///    if no frame is ready the clock simply waits (counted in Stalls).
///  - Player orders are posted as commands and run on the sim thread before the next day it computes. With Lead
///    days queued, an order given while day D is shown takes effect from day D + queued + 1 (the order panel
///    shows that day). Lead is small (default 3) so this stays a fraction of a second at normal speed.
///  - Invoke runs a read or write on the sim thread between days and returns the result (screens opened on pause,
///    saves, dev tools).
/// Determinism: commands run at day boundaries in post order, so a game is fully reproduced by (start save,
/// command log with days). Single-threaded runs and runner runs give identical worlds.
/// </summary>
public sealed class SimRunner<TView> : IDisposable
{
    /// <summary>Blocked: the day could not advance (a player battle or decision is pending); the runner paused itself.</summary>
    public readonly record struct Frame(int Day, TView View, double TickMs, bool Blocked = false);
    public readonly record struct LoggedCommand(int Day, string Name);

    readonly World w;
    readonly Func<World, TView> project;
    readonly ConcurrentQueue<Frame> frames = new();
    readonly ConcurrentQueue<(string name, Action<World> act)> commands = new();
    readonly ConcurrentQueue<Action<World>> invokes = new();
    readonly SemaphoreSlim wake = new(0, int.MaxValue);
    readonly Thread thread;
    readonly List<LoggedCommand> log = new();
    volatile bool stop, running;
    int queued;
    Exception fault;

    /// <summary>Days computed ahead of the screen (1..30).</summary>
    public int Lead { get; set; }
    /// <summary>Times the front end wanted a day that was not ready yet.</summary>
    public long Stalls { get; private set; }
    /// <summary>Slowest single tick seen on the sim thread (ms).</summary>
    public double MaxTickMs { get; private set; }
    public int Queued => Volatile.Read(ref queued);
    /// <summary>Exception that stopped the sim thread, if any (rethrown by TryTakeFrame).</summary>
    public Exception Fault => fault;
    /// <summary>Commands applied so far, with the day each took effect (for replays and bug reports).</summary>
    public IReadOnlyList<LoggedCommand> CommandLog { get { lock (log) return log.ToArray(); } }

    public SimRunner(World world, Func<World, TView> projector, int lead = 3)
    {
        w = world; project = projector; Lead = Math.Clamp(lead, 1, 30);
        thread = new Thread(Loop) { IsBackground = true, Name = "imperium-sim" };
        thread.Start();
    }

    /// <summary>Start or stop computing new days. Pausing keeps the days already queued.</summary>
    public bool Running { get => running; set { running = value; wake.Release(); } }

    /// <summary>Queue a player order; it runs on the sim thread before the next day is computed.</summary>
    public void Post(string name, Action<World> act) { commands.Enqueue((name, act)); wake.Release(); }

    /// <summary>Run f on the sim thread between days and wait for its result.</summary>
    public T Invoke<T>(Func<World, T> f)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        invokes.Enqueue(world => { try { tcs.SetResult(f(world)); } catch (Exception e) { tcs.SetException(e); } });
        wake.Release();
        while (!tcs.Task.Wait(100))
            if (fault != null || stop) throw new InvalidOperationException("simulation thread stopped", fault);
        return tcs.Task.GetAwaiter().GetResult();
    }

    /// <summary>Encode a save on the sim thread (between days); compression runs on a worker.</summary>
    public Task<byte[]> SaveAsync()
    {
        var raw = Invoke(BinSave.Encode);
        return Task.Run(() => BinSave.Compress(raw));
    }

    /// <summary>Take the next computed day, if ready. Called by the front end when its clock advances a day.</summary>
    public bool TryTakeFrame(out Frame f)
    {
        if (fault != null) throw new InvalidOperationException("simulation thread stopped", fault);
        if (frames.TryDequeue(out f)) { Interlocked.Decrement(ref queued); wake.Release(); return true; }
        Stalls++;
        return false;
    }

    /// <summary>Block until n days have been taken (headless tools and tests).</summary>
    public Frame TakeFrames(int n)
    {
        Frame last = default;
        for (int i = 0; i < n; i++)
            while (!TryTakeFrame(out last)) { Stalls--; Thread.Sleep(0); }
        return last;
    }

    void Loop()
    {
        try
        {
            while (!stop)
            {
                // commands first, so a read right after a command sees its effect
                while (commands.TryDequeue(out var c))
                {
                    c.act(w);
                    lock (log) log.Add(new LoggedCommand(w.day + 1, c.name));
                }
                while (invokes.TryDequeue(out var inv)) inv(w);
                if (running && Volatile.Read(ref queued) < Lead)
                {
                    long t0 = Stopwatch.GetTimestamp();
                    int before = w.day;
                    Engine.tick(w);
                    if (w.day == before)
                    {
                        running = false;
                        frames.Enqueue(new Frame(w.day, project(w), 0, true));
                        Interlocked.Increment(ref queued);
                        continue;
                    }
                    double ms = Stopwatch.GetElapsedTime(t0).TotalMilliseconds;
                    if (ms > MaxTickMs) MaxTickMs = ms;
                    frames.Enqueue(new Frame(w.day, project(w), ms));
                    Interlocked.Increment(ref queued);
                    continue;
                }
                wake.Wait(50);
            }
        }
        catch (Exception e)
        {
            fault = e;
            while (invokes.TryDequeue(out var inv)) { try { inv(w); } catch { } }
        }
    }

    public void Dispose()
    {
        stop = true; wake.Release();
        thread.Join();
    }
}
