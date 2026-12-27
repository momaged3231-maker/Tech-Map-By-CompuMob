namespace TechMap.Connector.Core.RouterManagement;

/// <summary>The authenticated view of a device: where it is, and what may talk to it.</summary>
public sealed record RouterSession(RouterTarget Target, HttpClient HttpClient);
