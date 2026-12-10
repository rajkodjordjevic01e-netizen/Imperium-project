// Province overlay: one province-id texture + a small palette per map mode. Repainting ownership or switching map
// modes only rewrites the palette (a few KB). Borders are found per pixel by comparing neighbouring cells, so they
// stay crisp at every zoom (realm borders thick, province borders faint and only when zoomed in, like 1.4.7).
shader_type canvas_item;

uniform sampler2D ids : filter_nearest;   // map w x h; r,g = province id + 1 (0 = water)
uniform sampler2D pal : filter_nearest;   // provinces x 4 rows: 0 fill rgba, 1 stripe rgba, 2 border key (r,g) + owned (b), 3 highlight
uniform vec2 cells;

int pid_at(vec2 c) {
	if (c.x < 0.0 || c.y < 0.0 || c.x >= cells.x || c.y >= cells.y) return -1;
	vec4 t = texelFetch(ids, ivec2(c), 0);
	return int(t.r * 255.0 + 0.5) + int(t.g * 255.0 + 0.5) * 256 - 1;
}
vec4 palv(int id, int row) { return texelFetch(pal, ivec2(id, row), 0); }
float bkey(int id) { if (id < 0) return -1.0; vec4 k = palv(id, 2); return floor(k.r * 255.0 + 0.5) + floor(k.g * 255.0 + 0.5) * 256.0; }
bool owned(int id) { return id >= 0 && palv(id, 2).b > 0.5; }

void fragment() {
	vec2 p = UV * cells;
	vec2 cell = floor(p);
	vec2 f = p - cell;
	int id = pid_at(cell);
	vec4 col = vec4(0.0);
	if (id >= 0) {
		col = palv(id, 0);
		vec4 st = palv(id, 1);
		if (st.a > 0.0 && mod(floor(p.x * 4.0) + floor(p.y * 4.0), 6.0) < 3.0) col = vec4(st.rgb, col.a);
		vec4 hl = palv(id, 3);
		if (hl.a > 0.0) col = mix(col, vec4(hl.rgb, max(col.a, hl.a)), hl.a);
	}
	vec2 px = fwidth(p);                  // map cells per screen pixel
	float k0 = bkey(id);
	bool o0 = owned(id);
	vec2 dirs[4] = vec2[](vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(0.0, -1.0), vec2(0.0, 1.0));
	float dists[4] = float[](f.x / px.x, (1.0 - f.x) / px.x, f.y / px.y, (1.0 - f.y) / px.y);
	float thick = 0.0, thin = 0.0;
	for (int i = 0; i < 4; i++) {
		int n = pid_at(cell + dirs[i]);
		if (n == id) continue;
		bool isThick;
		if (id < 0 || n < 0) { if (!(o0 || owned(n))) continue; isThick = true; }
		else isThick = bkey(n) != k0;
		float d = dists[i];
		if (isThick) thick = max(thick, clamp(1.4 - d, 0.0, 1.0));
		else thin = max(thin, clamp(0.8 - d, 0.0, 1.0));
	}
	if (px.x < 0.2) col = mix(col, vec4(40.0 / 255.0, 30.0 / 255.0, 20.0 / 255.0, max(col.a, 0.35)), thin * 0.6);
	col = mix(col, vec4(25.0 / 255.0, 18.0 / 255.0, 10.0 / 255.0, max(col.a, 0.85)), thick);
	COLOR = col;
}
