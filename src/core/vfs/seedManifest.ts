import githubData from '@/data/github.json';
import portfolioData from '@/data/portfolio.json';

export const VFS_SEED_VERSION = '2026.11.27-v1';

export const HIMANSHU_ASCII_BANNER = `    __  ___                              __          
   / / / (_)___ ___  ____ _____  _____/ /_  __  __
  / /_/ / / __ \`__ \\/ __ \`/ __ \\/ ___/ __ \\/ / / /
 / __  / / / / / / / /_/ / / / (__  ) / / / /_/ / 
/_/ /_/_/_/ /_/ /_/\\__,_/_/ /_/____/_/ /_/\\__,_/  `;

const VARIABLES_LUA = `local scheme = require("scheme.current")

return {
    -- Apps
    terminal                   = "kitty",
    browser                    = "zen-browser",
    editor                     = "codium",
    fileExplorer               = "thunar",
    audioSettings              = "pwvucontrol",

    -- Blur
    blurEnabled                = true,
    blurSize                   = 8,
    blurPasses                 = 2,

    -- Gaps
    workspaceGaps              = 20,
    windowGapsIn               = 5,
    windowGapsOut              = 10,
    singleWindowGapsOut        = 20,

    -- Window styling (edit & save in Codium to live-reload!)
    windowOpacity              = 0.95,
    windowRounding             = 15,
    windowBorderSize           = 1,
    activeWindowBorderColour   = "rgba(" .. scheme.primary .. "e6)",
    inactiveWindowBorderColour = "rgba(" .. scheme.onSurfaceVariant .. "11)",

    -- Keybinds
    kbLauncher                 = "SUPER + SUPER_L",
    kbTerminal                 = "SUPER + T",
    kbBrowser                  = "SUPER + W",
    kbFileExplorer             = "SUPER + E",
    kbCloseWindow              = "SUPER + Q",
    kbWindowFullscreen         = "SUPER + F",
    kbToggleWindowFloating     = "SUPER + ALT + Space",
    kbWindowPip                = "SUPER + ALT + Backslash",
    kbSystemMonitorWs          = "CTRL + SHIFT + Escape",
}
`;

const CAELESTIA_SHELL_JSON = `{
    "appearance": {
        "transparency": {
            "enabled": true
        }
    },
    "dashboard": {
        "resourceUpdateInterval": 1000
    },
    "general": {
        "apps": {
            "terminal": ["kitty"]
        }
    },
    "launcher": {
        "showOnHover": true
    },
    "services": {
        "audioIncrement": 0.05,
        "defaultPlayer": "Mozilla zen",
        "gpuType": "Auto",
        "smartScheme": true,
        "visualiserBars": 60
    },
    "sidebar": {
        "enabled": true
    },
    "utilities": {
        "maxToasts": 3,
        "toasts": {
            "nowPlaying": false
        }
    }
}
`;

const KITTY_CONF = `background_opacity          0.6
cursor_trail                1
window_padding_width        25

include themes/caelestia.conf

remember_window_size no
initial_window_width 800
initial_window_height 600
`;

const FISH_CONFIG = `if status is-interactive
    command -v starship &> /dev/null && starship init fish | source
    command -v zoxide &> /dev/null && zoxide init fish --cmd cd | source
    command -v eza &> /dev/null && alias ls='eza --icons --group-directories-first -1'

    abbr gs 'git status'
    abbr gd 'git diff'
    abbr gl 'git log'
    abbr l 'ls'
    abbr ll 'ls -l'
    abbr la 'ls -a'
    abbr lla 'ls -la'

    alias neo="neo-matrix -D --colormode=32 -C ~/.config/neo_emerald.txt"
    cat ~/.local/state/caelestia/sequences.txt 2> /dev/null
end
`;

const STARSHIP_TOML = `add_newline = false
continuation_prompt = "[▸▹ ](dimmed white)"

[character]
success_symbol = "[◎](bold italic bright-yellow)"
error_symbol = "[○](italic purple)"

[username]
format = "[⭘ $user]($style) "

[directory]
home_symbol = "⌂"
truncation_length = 2
`;

const NEO_EMERALD_TXT = `neo_color_version 1
-1
2,121,160,149
2,301,403,376
2,608,812,753
2,784,902,862
15,1000,1000,1000
`;

const BTOP_CONF = `color_theme = "caelestia"
theme_background = false
truecolor = true
rounded_corners = true
graph_symbol = "braille"
shown_boxes = "cpu mem net proc"
update_ms = 2000
proc_sorting = "cpu lazy"
`;

const CAVA_CONFIG = `[general]
framerate = 60

[color]
gradient = 1
gradient_count = 8
gradient_color_1 = '#94f2d1'
gradient_color_2 = '#a1eedc'
gradient_color_3 = '#95eadd'
gradient_color_4 = '#72d8cf'
gradient_color_5 = '#56cecd'
gradient_color_6 = '#84dbdd'
gradient_color_7 = '#5bd0df'
gradient_color_8 = '#c6c177'
`;

const OS_RELEASE = `NAME="CachyOS Linux"
PRETTY_NAME="CachyOS"
ID=cachyos
ID_LIKE=arch
BUILD_ID=rolling
HOME_URL="https://cachyos.org/"
`;

export function buildSeedFiles(): Record<string, string> {
  const files: Record<string, string> = {
    '/etc/os-release': OS_RELEASE,
    '/etc/hostname': 'OMEN\n',
    '/home/himanshu/.config/hypr/variables.lua': VARIABLES_LUA,
    '/home/himanshu/.config/hypr/hyprland.lua': `-- Hyprland Entry\nrequire("hyprland.general")\nrequire("hyprland.animations")\nrequire("hyprland.rules")\nrequire("hyprland.keybinds")\n`,
    '/home/himanshu/.config/hypr/hyprland/animations.lua': `hl.curve("emphasizedDecel", { type = "bezier", points = { { 0.05, 0.7 }, { 0.1, 1 } } })\nhl.curve("emphasizedAccel", { type = "bezier", points = { { 0.3, 0 }, { 0.8, 0.15 } } })\nhl.curve("standard", { type = "bezier", points = { { 0.2, 0 }, { 0, 1 } } })\n`,
    '/home/himanshu/.config/caelestia/shell.json': CAELESTIA_SHELL_JSON,
    '/home/himanshu/.config/kitty/kitty.conf': KITTY_CONF,
    '/home/himanshu/.config/fish/config.fish': FISH_CONFIG,
    '/home/himanshu/.config/fish/himanshu.txt': HIMANSHU_ASCII_BANNER,
    '/home/himanshu/.config/starship.toml': STARSHIP_TOML,
    '/home/himanshu/.config/neo_emerald.txt': NEO_EMERALD_TXT,
    '/home/himanshu/.config/btop/btop.conf': BTOP_CONF,
    '/home/himanshu/.config/cava/config': CAVA_CONFIG,
    '/home/himanshu/README.md': `# ${portfolioData.owner.name} (@${githubData.user.login})

> "${githubData.user.bio}"

${portfolioData.owner.about}

- Website: ${portfolioData.owner.website}
- GitHub: ${portfolioData.owner.github}
- Links: ${portfolioData.owner.links}
- Contact: ${portfolioData.owner.email}

Try running \`projects\`, \`gh\`, \`fastfetch\`, \`neo\`, or \`cava\` inside Kitty, or edit \`~/.config/hypr/variables.lua\` in Codium to live-update the desktop!
`,
    '/home/himanshu/Wallpapers/pokemon.mp4': '[Video Wallpaper: 1920x1080 @ 15fps WebM Loop]\n',
    '/home/himanshu/Wallpapers/forest-night.webp': '[Static Wallpaper: Emerald Canopy]\n',
    '/home/himanshu/Wallpapers/caelestia-default.webp': '[Static Wallpaper: Caelestia Horizons]\n',
    '/home/himanshu/Customisations/Kitty/gifs/tentacruel.webp': '[Animated Sprite]\n',
    '/home/himanshu/Customisations/Kitty/gifs/charizard.webp': '[Animated Sprite]\n',
    '/home/himanshu/Customisations/Kitty/gifs/mega-greninja.webp': '[Animated Sprite]\n',
    '/home/himanshu/Customisations/Kitty/gifs/iron-crown.webp': '[Animated Sprite]\n',
  };

  for (const project of portfolioData.projects) {
    files[`/home/himanshu/Projects/${project.name.replace(/\s+/g, '-')}/README.md`] = `# ${project.name}

**Status:** ${project.status}  
**Stack:** ${project.stack.join(' · ')}  
**GitHub:** ${project.githubUrl}
${project.liveUrl ? `**Live:** ${project.liveUrl}\n` : ''}
${project.summary}

## Highlights
${project.highlights.map((h) => `- ${h}`).join('\n')}
`;
  }

  for (const post of portfolioData.writing) {
    files[`/home/himanshu/Writing/${post.slug}.md`] = `# ${post.title}

*${post.date}* · [Read online](${post.url})

${post.summary}

> ${post.excerpt}
`;
  }

  return files;
}
