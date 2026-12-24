using System.Security.Cryptography;
using System.Text;

namespace TechMap.Connector.Service;

/// <summary>
/// The site token, encrypted at rest with DPAPI at machine scope.
///
/// Machine scope rather than user scope because the service runs as its own account and no
/// interactive login should be needed to start it. The trade is that any administrator on
/// this machine can decrypt it; that is accepted, because a local administrator can read the
/// process memory anyway, and the token only reaches discovery on one site.
/// </summary>
public sealed class TokenStore
{
    private readonly string _path;

    public TokenStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "token.dat");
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
            // A token written by another machine, or a corrupted file: treat as "no token" and
            // make the person enroll again rather than starting with a credential we cannot read.
            return null;
        }
    }

    public void Write(string token)
    {
        var encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(token), null, DataProtectionScope.LocalMachine);
        File.WriteAllBytes(_path, encrypted);
    }

    public void Clear()
    {
        if (File.Exists(_path))
        {
            File.Delete(_path);
        }
    }
}
