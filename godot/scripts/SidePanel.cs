using System;
using Godot;
using Imperium.Client;

namespace Imperium.Game;

/// <summary>Right-hand panel (1.4.7 side.js area): shows a UNode tree; hidden when empty.</summary>
public partial class SidePanel : CanvasLayer
{
    PanelContainer panel;
    ScrollContainer scroll;
    Control content;
    public bool MouseInside => panel.Visible && panel.GetGlobalRect().HasPoint(panel.GetViewport().GetMousePosition());
    public bool ButtonHeld => MouseInside && Input.IsMouseButtonPressed(MouseButton.Left);

    public override void _Ready()
    {
        panel = new PanelContainer { Theme = UiTheme.Get(), Visible = false };
        panel.AnchorLeft = 1; panel.AnchorRight = 1; panel.AnchorTop = 0; panel.AnchorBottom = 1;
        panel.OffsetLeft = -400; panel.OffsetRight = 0; panel.OffsetTop = 44; panel.OffsetBottom = 0;
        AddChild(panel);
        scroll = new ScrollContainer { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled };
        panel.AddChild(scroll);
    }

    public void Show(UNode n)
    {
        if (n == null) { panel.Visible = false; return; }
        panel.Visible = true;
        float sv = scroll.ScrollVertical;
        if (content != null) { scroll.RemoveChild(content); content.QueueFree(); }
        content = UiView.Render(n);
        content.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill;
        scroll.AddChild(content);
        scroll.CallDeferred(ScrollContainer.MethodName.SetVScroll, (int)sv);
    }
}
