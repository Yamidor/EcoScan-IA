import * as FileSystem from 'expo-file-system/legacy';
import { WasteCategory } from '../constants/categories';

export interface TokenUsage {
    promptTokens: number;
    responseTokens: number;
    totalTokens: number;
}

export interface AIResponse {
    categoria: WasteCategory;
    nombre: string;
    emoji: string;
    explicacion: string;
    instruccion: string;
    tokenUsage?: TokenUsage;
}

const API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

const MODEL = 'gemini-2.5-flash';
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;

const SYSTEM_PROMPT = `Eres un experto en clasificación de residuos sólidos. Analiza la imagen y clasifica el residuo en UNA de estas 4 categorías:

- organicos: (Caneca Verde) Restos de comida, cáscaras de frutas y verduras, residuos de jardín (hojas, ramas).
- aprovechables: (Caneca Blanca) Plástico, papel y cartón, vidrio, metales (latas). Deben estar limpios y secos.
- no_aprovechables: (Caneca Negra) Papel higiénico, servilletas sucias, residuos contaminados, empaques sucios.
- peligrosos: (Caneca Roja) Pilas, medicamentos vencidos, residuos hospitalarios.

Responde ÚNICAMENTE en formato JSON con esta estructura exacta, sin texto adicional ni markdown:
{
  "categoria": "organicos | aprovechables | no_aprovechables | peligrosos | desconocido",
  "nombre": "Nombre del residuo identificado",
  "emoji": "emoji representativo del residuo",
  "explicacion": "Por qué pertenece a esta categoría (máx 2 frases)",
  "instruccion": "Cómo desecharlo correctamente (máx 1 frase)"
}
Si no puedes identificar ningún residuo, usa la categoría "desconocido".`;

export const classifyWasteImage = async (imageUri: string): Promise<AIResponse> => {
    if (!API_KEY) {
        throw new Error('No se encontró la API key de Gemini. Verifica tu archivo .env.');
    }

    try {
        const base64Image = await FileSystem.readAsStringAsync(imageUri, {
            encoding: 'base64' as const,
        });

        const extension = imageUri.split('.').pop()?.toLowerCase() || 'jpeg';
        const mimeType = extension === 'png' ? 'image/png' : 'image/jpeg';

        const requestBody = {
            contents: [
                {
                    parts: [
                        { text: SYSTEM_PROMPT },
                        {
                            inlineData: {
                                mimeType: mimeType,
                                data: base64Image,
                            },
                        },
                        { text: 'Clasifica el residuo de esta imagen.' },
                    ],
                },
            ],
            generationConfig: {
                temperature: 0.1,
            },
        };

        const response = await fetch(GEMINI_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error?.message || `Error en la API: ${response.status}`);
        }

        const data = await response.json();

        if (!data.candidates || data.candidates.length === 0) {
            throw new Error('La API no devolvió una respuesta válida.');
        }

        const rawText = data.candidates[0].content.parts[0].text;

        try {
            const cleaned = rawText
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```\s*$/i, '')
                .trim();

            const parsedResp = JSON.parse(cleaned) as AIResponse;

            if (!parsedResp.categoria || !['organicos', 'aprovechables', 'no_aprovechables', 'peligrosos', 'desconocido'].includes(parsedResp.categoria)) {
                parsedResp.categoria = 'desconocido';
            }

            // Extract token usage from the API response
            if (data.usageMetadata) {
                parsedResp.tokenUsage = {
                    promptTokens: data.usageMetadata.promptTokenCount ?? 0,
                    responseTokens: data.usageMetadata.candidatesTokenCount ?? 0,
                    totalTokens: data.usageMetadata.totalTokenCount ?? 0,
                };
            }

            return parsedResp;
        } catch (parseError) {
            console.error('Error parsing Gemini response:', rawText);
            throw new Error('Gemini no devolvió un formato válido.');
        }
    } catch (error) {
        console.error(' classification error:', error);
        throw error;
    }
};
