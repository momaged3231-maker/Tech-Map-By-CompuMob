using System.Xml.Linq;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>What a camera said about itself when asked over ONVIF.</summary>
public sealed record OnvifIdentity
{
    public string? Manufacturer { get; init; }

    public string? Model { get; init; }

    public string? FirmwareVersion { get; init; }

    public string? SerialNumber { get; init; }

    public string? HardwareId { get; init; }

    /// <summary>Everything it answered, each value marked as observed by the ONVIF probe.</summary>
    public IReadOnlyList<ObservedValue> Values()
    {
        var values = new List<ObservedValue>();
        void Add(string field, string? value)
        {
            if (!string.IsNullOrWhiteSpace(value))
            {
                values.Add(new ObservedValue
                {
                    Field = field,
                    Value = value!.Trim(),
                    Source = EvidenceSource.Observed,
                    Method = DiscoveryMethod.Onvif,
                    Detail = "GetDeviceInformation",
                });
            }
        }

        Add("manufacturer", Manufacturer);
        Add("model", Model);
        Add("firmware", FirmwareVersion);
        Add("serial", SerialNumber);
        Add("hardware id", HardwareId);
        return values;
    }
}

/// <summary>
/// ONVIF: the camera body on UDP 3702 that WS-Discovery also uses, and the GetDeviceInformation
/// answer that carries the maker, the model and the serial.
///
/// This reads the answer only. Sending the request needs whatever credentials the camera wants,
/// and that belongs to the caller that holds them - there is nothing here that could put a
/// password on the wire by accident.
///
/// A camera that answers a discovery probe but refuses GetDeviceInformation stays a camera with
/// no model. That is the honest result, and it is why the two are separate records.
/// </summary>
public static class OnvifDeviceInformation
{
    public static OnvifIdentity? Parse(string xml)
    {
        XDocument document;
        try
        {
            document = XDocument.Parse(xml);
        }
        catch (System.Xml.XmlException)
        {
            return null;
        }

        var response = document.Descendants()
            .FirstOrDefault(element => element.Name.LocalName.Equals("GetDeviceInformationResponse", StringComparison.OrdinalIgnoreCase));
        if (response is null)
        {
            // A SOAP fault, or something that is not an ONVIF answer at all.
            return null;
        }

        var identity = new OnvifIdentity
        {
            Manufacturer = Child(response, "Manufacturer"),
            Model = Child(response, "Model"),
            FirmwareVersion = Child(response, "FirmwareVersion"),
            SerialNumber = Child(response, "SerialNumber"),
            HardwareId = Child(response, "HardwareId"),
        };

        // A response with every field empty told us nothing; it is not an identity.
        return identity.Values().Count == 0 ? null : identity;
    }

    private static string? Child(XElement parent, string name)
    {
        var value = parent.Elements()
            .FirstOrDefault(element => element.Name.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase))
            ?.Value
            ?.Trim();
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }
}
