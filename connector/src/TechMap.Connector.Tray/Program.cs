using TechMap.Connector.Tray;

// One tray icon, no window until it is asked for. A technician needs to see the state of the
// connector without opening anything, and to be able to close it without stopping the service.
ApplicationConfiguration.Initialize();
using var context = new TrayContext();
Application.Run(context);
