import mqtt from 'mqtt';
import { CATEGORIES, WasteCategory } from '../constants/categories';

// Broker MQTT público gratuito de HiveMQ (sin registro, sin configuración)
const BROKER_URL = 'wss://broker.hivemq.com:8884/mqtt';
const TOPIC = 'reciclaje/clasificacion';

let client: mqtt.MqttClient | null = null;

const getClient = (): mqtt.MqttClient => {
    if (client && client.connected) {
        console.log('[MQTT] ✅ Reutilizando cliente ya conectado.');
        return client;
    }

    console.log('[MQTT] 🔌 Creando nuevo cliente MQTT...');
    console.log('[MQTT]    Broker URL:', BROKER_URL);

    client = mqtt.connect(BROKER_URL, {
        clientId: `reciclaje_app_${Math.random().toString(16).slice(2, 8)}`,
        clean: true,
        reconnectPeriod: 3000,
        connectTimeout: 10000,
    });

    client.on('connect', () => {
        console.log('[MQTT] ✅ Conectado al broker exitosamente!');
        console.log('[MQTT]    Broker:', BROKER_URL);
        console.log('[MQTT]    Topic:', TOPIC);
    });

    client.on('reconnect', () => {
        console.log('[MQTT] 🔄 Intentando reconectar al broker...');
    });

    client.on('close', () => {
        console.log('[MQTT] 🔴 Conexión con broker cerrada.');
    });

    client.on('offline', () => {
        console.log('[MQTT] ⚠️ Cliente MQTT offline (sin conexión a internet?)');
    });

    client.on('error', (err) => {
        console.error('[MQTT] ❌ Error de conexión:', err.message);
    });

    return client;
};

/**
 * Publica la categoría clasificada al broker MQTT.
 * Mensajes: "V" -> Orgánicos | "B" -> Aprovechables | "N" -> No Aprovechables | "R" -> Peligrosos
 */
export const publishCategory = (categoria: WasteCategory): void => {
    console.log('[MQTT] 📤 Intentando publicar categoría:', categoria);

    const categoryInfo = CATEGORIES[categoria];
    if (!categoryInfo || !categoryInfo.mqttValue) {
        console.log('[MQTT] ⚠️ Categoría "desconocido", no se publica nada.');
        return;
    }

    console.log('[MQTT]    Valor a publicar:', categoryInfo.mqttValue);
    console.log('[MQTT]    Topic:', TOPIC);

    const mqttClient = getClient();

    const publish = () => {
        console.log('[MQTT] 🚀 Publicando mensaje:', categoryInfo.mqttValue);
        mqttClient.publish(TOPIC, categoryInfo.mqttValue, { qos: 1, retain: false }, (err) => {
            if (err) {
                console.error('[MQTT] ❌ Error al publicar:', err.message);
            } else {
                console.log('[MQTT] ✅ Mensaje publicado exitosamente!');
                console.log('[MQTT]    Topic  :', TOPIC);
                console.log('[MQTT]    Payload:', categoryInfo.mqttValue);
            }
        });
    };

    if (mqttClient.connected) {
        console.log('[MQTT] 🟢 Cliente ya conectado, publicando de inmediato...');
        publish();
    } else {
        console.log('[MQTT] 🟡 Cliente no conectado aún, esperando evento "connect"...');
        mqttClient.once('connect', () => {
            console.log('[MQTT] 🟢 Conexión establecida, publicando ahora...');
            publish();
        });
    }
};

export const disconnectMqtt = (): void => {
    if (client) {
        console.log('[MQTT] 🔌 Desconectando cliente MQTT...');
        client.end(true);
        client = null;
    }
};
