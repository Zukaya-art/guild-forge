declare module 'virtual:data' {
  const d: { anim: { version: string; frame_size: [number, number]; pivot_px: [number, number]; animations: AnimJson[] }; presets: PresetsJson; sheets: Record<string, string>; knight: { sheet: string; walk: number[][]; walkMs: number[]; speed: number } };
  export default d;
}
interface AnimJson { id: string; file: string; motion: 'walk' | 'run'; weapon: boolean; frames: number; frame_duration_ms: number[]; cycle_ms: number; move_px_per_cycle: [number, number]; frame_phase: string[]; ground_contact: string[][] }
interface Preset { id: string; cycle_ms: number; frame_duration_ms: number; playback_rate: number; ground_speed_px_per_s: number }
interface PresetsJson { default: string; distance_per_cycle: { screen_px: { x: number; y: number }; ground_px: number }; presets: Preset[]; walk_reference: { cycle_ms: number; distance_per_cycle: { screen_px: { x: number; y: number }; ground_px: number }; ground_speed_px_per_s: number } }
