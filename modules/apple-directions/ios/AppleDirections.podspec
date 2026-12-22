Pod::Spec.new do |s|
  s.name           = 'AppleDirections'
  s.version        = '1.0.0'
  s.summary        = 'Ruta en auto con MapKit (MKDirections) para el mapa del repartidor'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'FoodHub'
  s.homepage       = 'https://foodhub.work'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.source_files   = '**/*.{h,m,swift}'
  s.requires_arc   = true
  s.frameworks     = 'MapKit'
  s.dependency 'ExpoModulesCore'
end
