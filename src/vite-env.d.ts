/// <reference types="vite/client" />

declare module 'lucide-react' {
  import type * as React from 'react';
  export type LucideIcon = React.ComponentType<
    React.SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string }
  >;
  export const AlertTriangle: LucideIcon;
  export const ArrowLeft: LucideIcon;
  export const Bike: LucideIcon;
  export const Camera: LucideIcon;
  export const Car: LucideIcon;
  export const Check: LucideIcon;
  export const CheckCircle2: LucideIcon;
  export const ChevronRight: LucideIcon;
  export const Clock: LucideIcon;
  export const CloudRain: LucideIcon;
  export const Copy: LucideIcon;
  export const Flag: LucideIcon;
  export const Flame: LucideIcon;
  export const Gauge: LucideIcon;
  export const Layers: LucideIcon;
  export const Lock: LucideIcon;
  export const LogOut: LucideIcon;
  export const Map: LucideIcon;
  export const Moon: LucideIcon;
  export const Mountain: LucideIcon;
  export const Play: LucideIcon;
  export const Radio: LucideIcon;
  export const RotateCcw: LucideIcon;
  export const RotateCw: LucideIcon;
  export const Sparkles: LucideIcon;
  export const Star: LucideIcon;
  export const Sun: LucideIcon;
  export const Sunset: LucideIcon;
  export const Trophy: LucideIcon;
  export const User: LucideIcon;
  export const Users: LucideIcon;
  export const Volume2: LucideIcon;
  export const VolumeX: LucideIcon;
  export const Wifi: LucideIcon;
  export const WifiOff: LucideIcon;
  export const Zap: LucideIcon;
}
