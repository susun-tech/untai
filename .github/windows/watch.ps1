# Writes down every console window that can be seen, for as long as $Seconds, to $File.
param([int]$Seconds, [string]$File)
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Consoles {
  delegate bool Each(IntPtr window, IntPtr value);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr value);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int size);

  public static List<string> Watch(int seconds) {
    List<string> found = new List<string>();
    HashSet<IntPtr> seen = new HashSet<IntPtr>();
    DateTime end = DateTime.Now.AddSeconds(seconds);
    bool first = true;
    while (DateTime.Now < end) {
      EnumWindows(delegate(IntPtr window, IntPtr value) {
        StringBuilder name = new StringBuilder(200), title = new StringBuilder(400);
        GetClassNameW(window, name, 200);
        string kind = name.ToString();
        if (kind != "ConsoleWindowClass" && kind != "CASCADIA_HOSTING_WINDOW_CLASS") return true;
        if (!IsWindowVisible(window) || !seen.Add(window)) return true;
        GetWindowTextW(window, title, 400);
        found.Add((first ? "already there: " : "new: ") + kind + " " + title);
        return true;
      }, IntPtr.Zero);
      first = false;
      System.Threading.Thread.Sleep(5);
    }
    return found;
  }
}
'@
$found = [Consoles]::Watch($Seconds)
@("$($found.Count) console windows seen") + $found | Set-Content -Path $File
