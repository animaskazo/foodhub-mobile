import ExpoModulesCore
import MapKit

// Ruta en auto entre dos puntos con MKDirections (Apple Maps), sin servicios externos.
// Devuelve la línea de la ruta, la distancia en metros y el tiempo estimado en segundos.
public class AppleDirectionsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleDirections")

    AsyncFunction("route") { (fromLat: Double, fromLng: Double, toLat: Double, toLng: Double, promise: Promise) in
      let request = MKDirections.Request()
      request.source = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: fromLat, longitude: fromLng)))
      request.destination = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: toLat, longitude: toLng)))
      request.transportType = .automobile
      request.requestsAlternateRoutes = false
      MKDirections(request: request).calculate { response, error in
        guard let route = response?.routes.first else {
          promise.reject("ERR_NO_ROUTE", error?.localizedDescription ?? "No se encontró una ruta.")
          return
        }
        let count = route.polyline.pointCount
        var points = [CLLocationCoordinate2D](repeating: kCLLocationCoordinate2DInvalid, count: count)
        route.polyline.getCoordinates(&points, range: NSRange(location: 0, length: count))
        promise.resolve([
          "coordinates": points.map { ["latitude": $0.latitude, "longitude": $0.longitude] },
          "distance": route.distance,
          "expectedTravelTime": route.expectedTravelTime,
        ])
      }
    }
  }
}
