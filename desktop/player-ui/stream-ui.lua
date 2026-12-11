-- STREAM+ player controls for mpv: the same look as the Android player. Black scrim, round
-- white play button, soft translucent round and pill buttons, a slim seek bar with a small thumb.

local mp = require("mp")

local state = {
  visible = true,
  last_move = mp.get_time(),
  dragging = false,
  fit = 1,
  menu = nil,
  offset = 0,
  buttons = {},
  seek = nil,
}
local FITS = { "Fit", "Fill", "Zoom" }
local SPEEDS = { 0.5, 0.75, 1.0, 1.25, 1.5, 2.0 }
local overlay = mp.create_osd_overlay("ass-events")
local last_draw = 0

local function fmt(sec)
  if not sec or sec < 0 then sec = 0 end
  sec = math.floor(sec)
  local h, m, s = math.floor(sec / 3600), math.floor(sec % 3600 / 60), sec % 60
  if h > 0 then return string.format("%d:%02d:%02d", h, m, s) end
  return string.format("%d:%02d", m, s)
end

local function esc(text)
  return (tostring(text or ""):gsub("\\", "\\\\"):gsub("{", "\\{"):gsub("}", "\\}"))
end

-- ---------------------------------------------------------------- drawing helpers
local function rrect(x, y, w, h, r)
  r = math.min(r, w / 2, h / 2)
  local k = 0.5523 * r
  return string.format(
    "m %.1f %.1f l %.1f %.1f b %.1f %.1f %.1f %.1f %.1f %.1f l %.1f %.1f b %.1f %.1f %.1f %.1f %.1f %.1f l %.1f %.1f b %.1f %.1f %.1f %.1f %.1f %.1f l %.1f %.1f b %.1f %.1f %.1f %.1f %.1f %.1f",
    x + r, y, x + w - r, y,
    x + w - r + k, y, x + w, y + r - k, x + w, y + r,
    x + w, y + h - r,
    x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h,
    x + r, y + h,
    x + r - k, y + h, x, y + h - r + k, x, y + h - r,
    x, y + r,
    x, y + r - k, x + r - k, y, x + r, y
  )
end

local function shape(path, color, alpha)
  return string.format("{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H%s&\\1a&H%s&\\p1}%s{\\p0}", color, alpha, path)
end

local function text(x, y, str, size, align, bold, alpha, color)
  return string.format(
    "{\\an%d\\pos(%.1f,%.1f)\\fs%.1f\\b%d\\bord0\\shad0\\1c&H%s&\\1a&H%s&}%s",
    align, x, y, size, bold and 1 or 0, color or "FFFFFF", alpha or "00", esc(str)
  )
end

local WHITE, BLACK = "FFFFFF", "000000"
local SOFT = "D1" -- white at about 18% opacity, like the app's bg-white/[0.12..0.18]

local function add_button(lines, id, x, y, w, h, label, opts)
  opts = opts or {}
  local fill = opts.primary and "00" or SOFT
  lines[#lines + 1] = shape(rrect(x, y, w, h, h / 2), WHITE, fill)
  if opts.glyph then
    opts.glyph(x, y, w, h)
  else
    lines[#lines + 1] = text(x + w / 2, y + h / 2, label, opts.size or h * 0.42, 5, true, "00", opts.primary and BLACK or WHITE)
  end
  state.buttons[#state.buttons + 1] = { x = x, y = y, w = w, h = h, id = id }
end

local function hit(px, py)
  for _, b in ipairs(state.buttons) do
    if px >= b.x and px <= b.x + b.w and py >= b.y and py <= b.y + b.h then return b end
  end
  return nil
end

-- ---------------------------------------------------------------- render
local function render()
  local w, h = mp.get_osd_size()
  if not w or w == 0 then return end
  state.buttons = {}
  state.seek = nil
  if not state.visible then
    overlay.data = ""
    overlay.res_x, overlay.res_y = w, h
    overlay:update()
    return
  end
  local u = math.max(0.7, math.min(1.6, h / 720))
  local pos = mp.get_property_number("time-pos", 0)
  local dur = mp.get_property_number("duration", 0)
  local paused = mp.get_property_bool("pause", false)
  local lines = {}

  -- Scrim over the picture.
  lines[#lines + 1] = shape(string.format("m 0 0 l %d 0 %d %d 0 %d", w, w, h, h), BLACK, "80")

  -- Top: close and the title.
  local pad = 28 * u
  add_button(lines, "close", pad, pad, 48 * u, 48 * u, "×", { size = 30 * u })
  local title = mp.get_property("force-media-title") or mp.get_property("media-title") or ""
  lines[#lines + 1] = text(pad + 48 * u + 18 * u, pad + 24 * u, title, 22 * u, 4, true)

  -- Middle: back 10, play or pause, forward 10.
  local cx, cy = w / 2, h / 2
  add_button(lines, "back", cx - 120 * u - 28 * u, cy - 28 * u, 56 * u, 56 * u, "−10", { size = 17 * u })
  add_button(lines, "play", cx - 38 * u, cy - 38 * u, 76 * u, 76 * u, "", {
    primary = true,
    glyph = function(x, y, bw, bh)
      local mx0, my0 = x + bw / 2, y + bh / 2
      if paused then
        lines[#lines + 1] = shape(string.format("m %.1f %.1f l %.1f %.1f %.1f %.1f", mx0 - 9 * u, my0 - 15 * u, mx0 + 15 * u, my0, mx0 - 9 * u, my0 + 15 * u), BLACK, "00")
      else
        lines[#lines + 1] = shape(rrect(mx0 - 12 * u, my0 - 14 * u, 8 * u, 28 * u, 2 * u), BLACK, "00")
        lines[#lines + 1] = shape(rrect(mx0 + 4 * u, my0 - 14 * u, 8 * u, 28 * u, 2 * u), BLACK, "00")
      end
    end,
  })
  add_button(lines, "fwd", cx + 120 * u - 28 * u, cy - 28 * u, 56 * u, 56 * u, "+10", { size = 17 * u })

  -- Bottom: seek bar with times.
  local row_y = h - 104 * u
  local x0, x1 = pad + 64 * u, w - pad - 64 * u
  lines[#lines + 1] = text(pad, row_y, fmt(pos), 15 * u, 4, false, "30")
  lines[#lines + 1] = text(w - pad, row_y, fmt(dur), 15 * u, 6, false, "30")
  local track_h = 4 * u
  lines[#lines + 1] = shape(rrect(x0, row_y - track_h / 2, x1 - x0, track_h, track_h / 2), WHITE, "C0")
  local frac = (dur and dur > 0) and math.min(1, math.max(0, pos / dur)) or 0
  if frac > 0 then
    lines[#lines + 1] = shape(rrect(x0, row_y - track_h / 2, (x1 - x0) * frac, track_h, track_h / 2), WHITE, "00")
  end
  local tr = 7 * u
  lines[#lines + 1] = shape(rrect(x0 + (x1 - x0) * frac - tr, row_y - tr, tr * 2, tr * 2, tr), WHITE, "00")
  state.seek = { x0 = x0, x1 = x1, y = row_y - 18 * u, h = 36 * u }

  -- Bottom right: pills.
  local speed = mp.get_property_number("speed", 1)
  local pills = {
    { "audio", "Audio" },
    { "sub", "Subtitles" },
    { "speed", (speed == math.floor(speed) and string.format("%d", speed) or tostring(speed)) .. "×" },
    { "fit", FITS[state.fit] },
  }
  local ph, gap = 38 * u, 10 * u
  local right = w - pad
  for i = #pills, 1, -1 do
    local label = pills[i][2]
    local pw = 36 * u + #label * 8.6 * u
    add_button(lines, pills[i][1], right - pw, h - pad - ph, pw, ph, label, { size = 15 * u })
    right = right - pw - gap
  end

  if state.menu then
    local kind = state.menu
    local rows = {}
    if kind == "sub" then
      local none = mp.get_property("sid") == "no" or mp.get_property("sid") == nil
      rows[#rows + 1] = { id = "no", name = "Off", detail = "", selected = none }
    end
    for _, t in ipairs(mp.get_property_native("track-list") or {}) do
      if t.type == (kind == "audio" and "audio" or "sub") then
        local name = t.title or t.lang or ("Track " .. tostring(t.id))
        local detail = {}
        if t.title and t.lang then detail[#detail + 1] = t.lang end
        if kind == "audio" then
          if t.codec then detail[#detail + 1] = t.codec end
          if t["demux-channel-count"] then detail[#detail + 1] = t["demux-channel-count"] .. " ch" end
        elseif t.external then
          detail[#detail + 1] = "add-on"
        end
        rows[#rows + 1] = { id = tostring(t.id), name = name, detail = table.concat(detail, " · "), selected = t.selected }
      end
    end
    if #rows == 0 or (kind == "sub" and #rows == 1) then
      rows[#rows + 1] = { id = "none", name = kind == "audio" and "No other audio" or "No subtitles in this video", detail = "", selected = false }
    end
    local row_h, panel_w, head_h = 46 * u, 360 * u, 52 * u
    local avail = h - 2 * pad - ph - 24 * u - head_h - 40 * u
    local visible_rows = math.max(1, math.min(#rows, math.floor(avail / row_h)))
    state.offset = math.max(0, math.min(state.offset, #rows - visible_rows))
    local panel_h = head_h + visible_rows * row_h + 12 * u
    local px = w - pad - panel_w
    local py = h - pad - ph - 14 * u - panel_h
    lines[#lines + 1] = shape(rrect(px, py, panel_w, panel_h, 26 * u), "1A1A1A", "08")
    lines[#lines + 1] = text(px + 24 * u, py + head_h / 2 + 2 * u, kind == "audio" and "Audio" or "Subtitles", 20 * u, 4, true)
    for i = 1, visible_rows do
      local row = rows[i + state.offset]
      local ry = py + head_h + (i - 1) * row_h
      if row.selected then
        lines[#lines + 1] = shape(rrect(px + 10 * u, ry + 2 * u, panel_w - 20 * u, row_h - 4 * u, (row_h - 4 * u) / 2), WHITE, SOFT)
        lines[#lines + 1] = shape(rrect(px + 24 * u, ry + row_h / 2 - 4 * u, 8 * u, 8 * u, 4 * u), WHITE, "00")
      end
      local fits = row.detail ~= "" and 22 or 36
      lines[#lines + 1] = text(px + 44 * u, ry + row_h / 2, string.sub(row.name, 1, 30), 16 * u, 4, true, row.id == "none" and "60" or "00")
      if row.detail ~= "" then
        lines[#lines + 1] = text(px + panel_w - 24 * u, ry + row_h / 2, string.sub(row.detail, 1, 22), 13 * u, 6, false, "60")
      end
      if row.id ~= "none" then
        state.buttons[#state.buttons + 1] = { x = px + 10 * u, y = ry, w = panel_w - 20 * u, h = row_h, id = "row:" .. kind .. ":" .. row.id }
      end
    end
    state.panel = { x = px, y = py, w = panel_w, h = panel_h }
    state.row_count, state.visible_rows = #rows, visible_rows
  else
    state.panel = nil
  end

  overlay.res_x, overlay.res_y = w, h
  overlay.data = table.concat(lines, "\n")
  overlay:update()
end

local function redraw(force)
  local now = mp.get_time()
  if not force and now - last_draw < 0.08 then return end
  last_draw = now
  render()
end

-- ---------------------------------------------------------------- behaviour
local function show()
  state.last_move = mp.get_time()
  if not state.visible then
    state.visible = true
    redraw(true)
  end
end

local function seek_to(px)
  local s = state.seek
  if not s then return end
  local frac = math.min(1, math.max(0, (px - s.x0) / (s.x1 - s.x0)))
  mp.commandv("seek", string.format("%.3f", frac * 100), "absolute-percent")
  redraw(true)
end

local function msg(text_) mp.osd_message(text_, 2) end

local function track_name(kind)
  local id = mp.get_property(kind == "audio" and "aid" or "sid")
  if id == "no" or not id then return "Off" end
  local tracks = mp.get_property_native("track-list") or {}
  for _, t in ipairs(tracks) do
    if t.type == (kind == "audio" and "audio" or "sub") and t.selected then
      return t.title or t.lang or ("Track " .. tostring(t.id))
    end
  end
  return "On"
end

local actions = {
  close = function() mp.commandv("quit") end,
  back = function() mp.commandv("seek", "-10") end,
  fwd = function() mp.commandv("seek", "10") end,
  play = function() mp.commandv("cycle", "pause") end,
  audio = function() state.menu = state.menu == "audio" and nil or "audio"; state.offset = 0 end,
  sub = function() state.menu = state.menu == "sub" and nil or "sub"; state.offset = 0 end,
  speed = function()
    local current = mp.get_property_number("speed", 1)
    local next_speed = SPEEDS[1]
    for i, v in ipairs(SPEEDS) do
      if math.abs(v - current) < 0.01 then next_speed = SPEEDS[i % #SPEEDS + 1] break end
    end
    mp.set_property_number("speed", next_speed)
  end,
  fit = function()
    state.fit = state.fit % #FITS + 1
    if state.fit == 1 then
      mp.set_property("keepaspect", "yes"); mp.set_property_number("panscan", 0)
    elseif state.fit == 2 then
      mp.set_property("keepaspect", "no"); mp.set_property_number("panscan", 0)
    else
      mp.set_property("keepaspect", "yes"); mp.set_property_number("panscan", 1)
    end
  end,
}

mp.add_forced_key_binding("MBTN_LEFT", "stream_ui_click", function(event)
  local mouse = mp.get_property_native("mouse-pos")
  if not mouse then return end
  local mx, my = mouse.x, mouse.y
  if event.event == "down" then
    show()
    local s = state.seek
    if state.visible and s and mx >= s.x0 - 12 and mx <= s.x1 + 12 and my >= s.y and my <= s.y + s.h then
      state.dragging = true
      seek_to(mx)
    end
  elseif event.event == "up" then
    if state.dragging then
      state.dragging = false
      return
    end
    local b = hit(mx, my)
    if b and state.visible then
      local kind, id = b.id:match("^row:(%a+):(.+)$")
      if kind then
        mp.set_property(kind == "audio" and "aid" or "sid", id)
        state.menu = nil
      else
        actions[b.id]()
      end
      redraw(true)
    elseif state.menu then
      state.menu = nil
      redraw(true)
    else
      mp.commandv("cycle", "pause")
    end
  end
end, { complex = true })

mp.observe_property("mouse-pos", "native", function(_, pos)
  if pos and state.dragging then seek_to(pos.x) end
  show()
  if state.visible then redraw(false) end
end)

for _, name in ipairs({ "time-pos", "pause", "speed", "duration", "osd-dimensions" }) do
  mp.observe_property(name, "native", function() if state.visible then redraw(name ~= "time-pos") end end)
end

mp.add_periodic_timer(0.25, function()
  local paused = mp.get_property_bool("pause", false)
  if state.visible and not paused and not state.dragging and not state.menu and mp.get_time() - state.last_move > 4 then
    state.visible = false
    redraw(true)
  end
end)

mp.add_forced_key_binding("WHEEL_DOWN", "stream_ui_wheel_down", function()
  if state.menu then state.offset = state.offset + 1; redraw(true) else mp.commandv("add", "volume", "-2") end
end)
mp.add_forced_key_binding("WHEEL_UP", "stream_ui_wheel_up", function()
  if state.menu then state.offset = math.max(0, state.offset - 1); redraw(true) else mp.commandv("add", "volume", "2") end
end)
mp.add_forced_key_binding("ESC", "stream_ui_esc", function()
  if state.menu then state.menu = nil; redraw(true) else mp.commandv("set", "fullscreen", "no") end
end)

mp.register_event("file-loaded", function() show(); redraw(true) end)
