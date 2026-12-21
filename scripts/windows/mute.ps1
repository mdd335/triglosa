# Silences the test machine's sound, so that what a test speaks or plays is
# not heard on the Mac it runs on. Windows keeps the setting across restarts.
# Run in the desktop session (desk.sh); `-Off` turns the sound on again.
param([switch]$Off)

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i(); int j(); int k(); int l(); int m(); int n(); int o(); int p();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, Guid context);
  int GetMute(out bool mute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
public static class Sound {
  public static bool Mute(bool mute) {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice d; e.GetDefaultAudioEndpoint(0, 1, out d);
    var id = typeof(IAudioEndpointVolume).GUID; object o;
    d.Activate(ref id, 23, IntPtr.Zero, out o);
    var v = (IAudioEndpointVolume)o; v.SetMute(mute, Guid.Empty);
    bool now; v.GetMute(out now); return now;
  }
}
"@
"muted: " + [Sound]::Mute(-not $Off)
