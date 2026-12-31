using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;

namespace TechMap.Connector.Service;

/// <summary>
/// The key this machine's orders are signed with, encrypted at rest with DPAPI at machine scope.
///
/// It arrives once, from the server, over the channel the site token already authenticated, and
/// it is never sent back. From then on an order that does not verify with this key is refused -
/// which is the whole point: an order can install a build and restart a service, so it has to be
/// something only the server could have written.
///
/// It is a separate file from token.dat on purpose. Re-enrolling replaces the token and must not
/// silently keep a key that no longer matches the credential.
/// </summary>
public sealed class CommandKeyStore
{
    private readonly string _path;

    public CommandKeyStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "command-key.dat");
    }

    public string? Read()
    {
        if (!File.Exists(_path))
        {
            return null;
        }

        try
        {
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(_path), null, DataProtectionScope.LocalMachine);
            return Encoding.UTF8.GetString(plain);
        }
        catch (CryptographicException)
        {
            // Written by another machine, or damaged: no key rather than a key we cannot read.
            return null;
        }
    }

    public void Write(string keyBase64)
    {
        var encrypted = ProtectedData.Protect(
            Encoding.UTF8.GetBytes(keyBase64),
            null,
            DataProtectionScope.LocalMachine);
        File.WriteAllBytes(_path, encrypted);
        RestrictToSystemAndAdmins(_path);
    }

    private static void RestrictToSystemAndAdmins(string path)
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        try
        {
            var fileInfo = new FileInfo(path);
            var security = fileInfo.GetAccessControl();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);

            var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
            var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
            security.SetAccessRule(new FileSystemAccessRule(system, FileSystemRights.FullControl, AccessControlType.Allow));
            security.SetAccessRule(new FileSystemAccessRule(admins, FileSystemRights.FullControl, AccessControlType.Allow));
            fileInfo.SetAccessControl(security);
        }
        catch (Exception) when (OperatingSystem.IsWindows())
        {
            // Best effort: DPAPI still protects the content.
        }
    }
}
