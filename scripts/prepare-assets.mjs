import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const root = path.resolve(import.meta.dirname, '..');
const outSprites = path.join(root, 'public/assets/sprites');
const outFonts = path.join(root, 'public/assets/fonts');

fs.mkdirSync(outSprites, { recursive: true });
fs.mkdirSync(outFonts, { recursive: true });

const spritesSrcDir = process.env.SPRITES_SRC_DIR || '';
const fontsTtfDir = process.env.FONTS_TTF_DIR || '/usr/share/fonts/TTF';
const gsfTtfPath = process.env.GSF_TTF_PATH || '';

const sprites = [
  ['tentacruel.webp', 'tentacruel.gif'],
  ['bulbasaur.webp', 'bulbasaur.gif'],
  ['charizard.webp', 'charizard.gif'],
  ['rapidash.webp', 'rapidash.gif'],
  ['iron-crown.webp', 'iron-crown.gif'],
  ['mega-greninja.webp', 'mega-greninja.gif'],
  ['mega-chesnaught.webp', 'mega-chesnaught.gif'],
  ['mega-drampa.webp', 'mega-drampa.gif'],
  ['mega-golisopod.webp', 'mega-golisopod.gif'],
  ['kitty-featured.webp', 'featured.gif'],
];

const fontsOnly = process.argv.includes('--fonts-only');
const includeGsf = process.argv.includes('--include-gsf');

if (!fontsOnly) {
  if (!spritesSrcDir || !fs.existsSync(spritesSrcDir)) {
    console.log('Skipping sprite conversion (set SPRITES_SRC_DIR to a directory of source GIFs to rebuild).');
  } else {
    for (const [outName, srcName] of sprites) {
      const src = path.join(spritesSrcDir, srcName);
      const dst = path.join(outSprites, outName);
      if (!fs.existsSync(src)) {
        console.warn(`Missing source sprite, skipping: ${src}`);
        continue;
      }
      execFileSync(
        'ffmpeg',
        ['-y', '-v', 'error', '-i', src, '-c:v', 'libwebp_anim', '-lossless', '1', '-compression_level', '6', '-loop', '0', dst],
        { stdio: 'inherit' },
      );
    }
    console.log('Sprites converted.');
  }
}

if (includeGsf) {
  if (!gsfTtfPath || !fs.existsSync(gsfTtfPath)) {
    console.warn('Skipping google-sans-flex.woff2 (set GSF_TTF_PATH to source GoogleSansFlex TTF).');
  } else {
    const gsfBuf = fs.readFileSync(gsfTtfPath);
    const latinChars = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') +
      '•—–‘’“”°±×÷≠≤≥←→↑↓✦◎○△⌂◄▶▼▲◈◌●■□░▃█\u00A0\u2026';
    const gsfWoff2 = await subsetFont(gsfBuf, latinChars, { targetFormat: 'woff2' });
    fs.writeFileSync(path.join(outFonts, 'google-sans-flex.woff2'), gsfWoff2);
  }
} else {
  console.log('Skipping google-sans-flex.woff2 (committed 81 KB subset preserved; pass --include-gsf to rebuild).');
}

const jbRegPath = path.join(fontsTtfDir, 'JetBrainsMonoNerdFontMono-Regular.ttf');
const jbBoldPath = path.join(fontsTtfDir, 'JetBrainsMonoNerdFontMono-Bold.ttf');
const matPath = path.join(fontsTtfDir, 'MaterialSymbolsRounded[FILL,GRAD,opsz,wght].ttf');

if (fs.existsSync(jbRegPath) && fs.existsSync(jbBoldPath)) {
  const jbChars = [
    ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)),
    ...'╭╮╰╯─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬',
    ...'▀▁▂▃▄▅▆▇█▉▊▋▌▍▎▏▐░▒▓',
    ...Array.from({ length: 256 }, (_, i) => String.fromCodePoint(0x2800 + i)),
    ...'◎○■◌□▼⭘⌂◈△▴▾●▪▸▹┼',
    ...'󰻀',
    ...'󰄛󰌽󰈹󰆍󰉋󰎈󰍹󰣇󰖩󰂯󰁹󰂄󰕾󰍬󰔏󰘚󰋊󰍛',
    ...'•—–…°±×÷←→↑↓✓✗✦',
  ].join('');
  fs.writeFileSync(
    path.join(outFonts, 'jetbrains-mono-nf-regular.woff2'),
    await subsetFont(fs.readFileSync(jbRegPath), jbChars, { targetFormat: 'woff2' }),
  );
  fs.writeFileSync(
    path.join(outFonts, 'jetbrains-mono-nf-bold.woff2'),
    await subsetFont(fs.readFileSync(jbBoldPath), jbChars, { targetFormat: 'woff2' }),
  );
  console.log('JetBrainsMono Nerd Font subsetted.');
} else {
  console.log(`Skipping JetBrainsMono Nerd Font (not found under ${fontsTtfDir}).`);
}

const iconNames = [
  'account_tree', 'add', 'air', 'album', 'android', 'animation', 'apps', 'arrow_back', 'arrow_forward', 'arrow_upward',
  'article', 'aspect_ratio', 'auto_awesome', 'backspace', 'balance', 'battery_3_bar', 'battery_4_bar', 'battery_5_bar',
  'battery_6_bar', 'battery_charging_full', 'battery_full', 'bedtime', 'bluetooth', 'bluetooth_connected',
  'bluetooth_disabled', 'bolt', 'bookmark', 'brightness_1', 'brightness_2', 'brightness_3', 'brightness_4', 'brightness_5',
  'brightness_6', 'brightness_7', 'bug_report', 'build', 'cable', 'calculate', 'calendar_month', 'cancel', 'category',
  'check', 'check_circle', 'checklist', 'chevron_left', 'chevron_right', 'clear_all', 'clear_day', 'clock_arrow_up',
  'close', 'close_fullscreen', 'cloud', 'code', 'code_blocks', 'coffee', 'commit', 'compare', 'compare_arrows', 'content_copy',
  'content_paste', 'contrast', 'create_new_folder', 'dangerous', 'dark_mode', 'dashboard', 'dashboard_customize', 'data_object', 'delete', 'deployed_code', 'description', 'desktop_mac',
  'desktop_windows', 'developer_board', 'device_hub', 'devices_other', 'dns', 'dock_to_bottom', 'download', 'draft', 'drive_file_rename_outline', 'edit',
  'edit_document', 'edit_note', 'energy_savings_leaf', 'equal', 'error', 'error_outline', 'expand_less', 'expand_more', 'explore', 'extension',
  'favorite', 'filter_alt', 'filter_b_and_w', 'find_in_page', 'foggy', 'folder', 'folder_code', 'folder_off', 'folder_open', 'folder_special', 'fork_right', 'forum', 'fullscreen',
  'fullscreen_exit', 'function', 'gamepad', 'globe', 'graphic_eq', 'grid_view', 'hard_disk', 'hard_drive', 'headphones',
  'help_outline', 'home', 'hourglass_empty', 'hub', 'image', 'info', 'keep', 'keyboard', 'keyboard_arrow_down', 'keyboard_command_key', 'lan',
  'laptop', 'language', 'layers', 'light_mode', 'link', 'link_off', 'location_on', 'lock', 'lock_open', 'logout', 'looks', 'mail', 'manage_search',
  'memory', 'memory_alt', 'menu', 'mic', 'mic_off', 'monitor_heart', 'more_vert', 'motion_photos_off', 'mouse',
  'music_note', 'network_check', 'network_wifi', 'network_wifi_1_bar', 'network_wifi_2_bar', 'network_wifi_3_bar',
  'no_sound', 'note_add', 'notifications', 'notifications_off', 'notifications_paused', 'nutrition', 'open_in_full',
  'open_in_new', 'palette', 'partly_cloudy_day', 'pause', 'person', 'photo_camera', 'picture_in_picture_alt', 'pip',
  'play_arrow', 'power_settings_new', 'preview', 'public', 'push_pin', 'queue_music', 'rainy', 'redo', 'refresh',
  'remove', 'repeat', 'repeat_one', 'restart_alt', 'rocket_launch', 'router', 'save', 'schedule', 'school', 'screen_record',
  'screenshot_monitor', 'screenshot_region', 'sd_storage', 'search', 'select_window', 'sentiment_calm',
  'sentiment_very_dissatisfied', 'settings', 'shield', 'shuffle', 'signal_wifi_0_bar', 'skip_next', 'skip_previous', 'smartphone',
  'sort', 'speaker', 'speed', 'splitscreen', 'star', 'stop', 'storage', 'style', 'swap_vert', 'tab', 'tab_unselected',
  'terminal', 'thermostat', 'thunderstorm', 'tune', 'tv', 'undo', 'update', 'upload', 'upload_file', 'view_list',
  'visibility', 'visibility_off', 'volume_down', 'volume_mute', 'volume_off', 'volume_up', 'vpn_key', 'wallpaper',
  'wallpaper_slideshow', 'warning', 'water_drop', 'wb_twilight', 'web', 'wifi', 'wifi_find', 'wifi_off', 'workspaces',
  'zoom_in', 'zoom_out',
];
const sortedIcons = [...new Set(iconNames)].sort();
let matWoff2 = null;
try {
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const cssUrl = `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400..700,0..1,-25..0&icon_names=${sortedIcons.join(',')}`;
  const cssRes = await fetch(cssUrl, { headers: { 'User-Agent': ua } });
  const css = await cssRes.text();
  const fontUrl = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
  if (!fontUrl) throw new Error(`Google Fonts CSS did not return URL (HTTP ${cssRes.status})`);
  const fontRes = await fetch(fontUrl, { headers: { 'User-Agent': ua } });
  matWoff2 = Buffer.from(await fontRes.arrayBuffer());
} catch (err) {
  if (fs.existsSync(matPath)) {
    console.warn('Falling back to local Material Symbols TTF subset:', err instanceof Error ? err.message : String(err));
    const matBuf = fs.readFileSync(matPath);
    const matText = Array.from(new Set(sortedIcons.join('\n').split(''))).join('') + sortedIcons.join(' ');
    matWoff2 = await subsetFont(matBuf, matText, { targetFormat: 'woff2' });
  } else {
    console.log('Skipping Material Symbols font (network unavailable and no local TTF found).');
  }
}
if (matWoff2) {
  fs.writeFileSync(path.join(outFonts, 'material-symbols-rounded.woff2'), matWoff2);
  console.log(`Material Symbols updated (${(matWoff2.length / 1024).toFixed(1)} KB).`);
}
