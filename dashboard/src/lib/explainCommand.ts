/**
 * One-line, plain-English explanations for commands bots commonly run after
 * breaking in. Matching is by regex on the whole command; first match wins.
 */
const RULES: [RegExp, string][] = [
  [/(wget|curl|tftp|ftpget)\b.*(\.sh|http)/i, 'Downloads a file from the attacker, usually malware'],
  [/chmod\s+\+?[0-7x]+/i, 'Makes a downloaded file executable so it can run'],
  [/\/etc\/(passwd|shadow)\b/i, 'Reads the list of user accounts'],
  [/(^|[;&|]\s*)(passwd|chpasswd)\b/i, 'Tries to change a password to lock the owner out'],
  [/authorized_keys/i, 'Plants an SSH key so they can log back in without a password'],
  [/^crontab\s+-l\b/i, 'Lists scheduled tasks, often before adding its own'],
  [/crontab|\/etc\/cron/i, 'Schedules itself to run again, to survive a reboot'],
  [/history\s+-c|unset\s+HISTFILE|rm .*\.bash_history/i, 'Wipes the command history to cover its tracks'],
  [/xmrig|minerd|stratum|cryptonight|\bmining\b/i, 'Sets up cryptocurrency mining on the machine'],
  [/^uname\b/i, 'Checks which operating system and CPU the machine has'],
  [/nproc|\/proc\/cpuinfo|lscpu/i, 'Counts CPU cores, to judge whether the machine is worth mining on'],
  [/free\b|\/proc\/meminfo/i, 'Checks how much memory the machine has'],
  [/^w$|^who\b|^last\b/i, 'Checks who else is logged in'],
  [/^whoami|^id\b/i, 'Checks which user it is running as'],
  [/^ps\b|^top\b/i, 'Lists running programs, often to look for rival malware'],
  [/pkill|killall|kill -9/i, 'Kills other programs, often competing malware'],
  [/^ls\b/i, 'Looks around the file system'],
  [/^cd\b/i, 'Moves to another folder'],
  [/iptables|ufw/i, 'Changes firewall rules'],
  [/^echo\b.*\|\s*(sh|bash)/i, 'Runs a hidden script passed through echo'],
  [/base64\s+-d/i, 'Decodes a hidden (base64-encoded) script'],
  [/^echo\b/i, 'Prints text, often to test that the shell works'],
  [/ifconfig|ip a(ddr)?\b/i, 'Looks at the network setup'],
  [/^(sh|bash|\.\/)/i, 'Runs a script or program'],
  [/^enable$|^system$|^shell$/i, 'Router commands: the bot thinks this might be a network device'],
];

export function explainCommand(cmd: string): string | null {
  const c = cmd.trim();
  for (const [re, text] of RULES) if (re.test(c)) return text;
  return null;
}
