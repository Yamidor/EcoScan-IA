export type WasteCategory = 'organicos' | 'aprovechables' | 'no_aprovechables' | 'peligrosos' | 'desconocido';

export interface CategoryInfo {
  id: WasteCategory;
  name: string;
  color: string;
  defaultEmoji: string;
  mqttValue: string; // valor publicado por MQTT a la ESP8266
}

export const CATEGORIES: Record<WasteCategory, CategoryInfo> = {
  organicos: {
    id: 'organicos',
    name: 'Orgánicos (Verde)',
    color: '#4CAF50', // Verde
    defaultEmoji: '🍃',
    mqttValue: 'V',
  },
  aprovechables: {
    id: 'aprovechables',
    name: 'Reciclables (Blanca)',
    color: '#E0E0E0', // Blanca (Off-white para contraste)
    defaultEmoji: '♻️',
    mqttValue: 'B',
  },
  no_aprovechables: {
    id: 'no_aprovechables',
    name: 'No Reciclables (Negra)',
    color: '#424242', // Negra / Gris oscuro
    defaultEmoji: '🗑️',
    mqttValue: 'N',
  },
  peligrosos: {
    id: 'peligrosos',
    name: 'Peligrosos (Roja)',
    color: '#F44336', // Roja
    defaultEmoji: '⚠️',
    mqttValue: 'R',
  },
  desconocido: {
    id: 'desconocido',
    name: 'No Identificado',
    color: '#9E9E9E',
    defaultEmoji: '❓',
    mqttValue: '',
  },
};
