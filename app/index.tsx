import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, useEffect } from 'react';
import {
    ActivityIndicator,
    Image,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    Animated,
    Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORIES } from '../constants/categories';
import { AIResponse, classifyWasteImage } from '../services/geminiService';
import { publishCategory } from '../services/mqttService';

// --- Animated Bin Component ---
const AnimatedBin = ({ color, name, emoji, isOpen }: { color: string, name: string, emoji: string, isOpen: boolean }) => {
    const animValue = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.timing(animValue, {
            toValue: isOpen ? 1 : 0,
            duration: 600,
            useNativeDriver: true,
            easing: Easing.inOut(Easing.ease),
        }).start();
    }, [isOpen]);

    const lidRotation = animValue.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '-45deg']
    });

    const lidTranslateY = animValue.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -18]
    });

    const lidTranslateX = animValue.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -8]
    });

    return (
        <View style={binStyles.container}>
            {/* The lid container to group lid and handle */}
            <Animated.View style={[
                binStyles.lidAnchor,
                { transform: [{ translateY: lidTranslateY }, { translateX: lidTranslateX }, { rotate: lidRotation }] }
            ]}>
                <View style={[binStyles.lid, { backgroundColor: color }]}>
                    <View style={binStyles.handle} />
                </View>
            </Animated.View>
            
            {/* The bin body */}
            <View style={[binStyles.body, { backgroundColor: color }]}>
                <View style={binStyles.bodyInner}>
                    <Text style={binStyles.emoji}>{emoji}</Text>
                </View>
            </View>
            
            <Text style={binStyles.nameText} numberOfLines={2}>{name.replace(/ \(.+\)/, '')}</Text>
        </View>
    );
};

const binStyles = StyleSheet.create({
    container: {
        alignItems: 'center',
        marginHorizontal: 10,
        marginVertical: 10,
        width: '40%', // 40% ensures 2 columns with spacing
    },
    lidAnchor: {
        width: 66,
        height: 12,
        alignItems: 'center',
        justifyContent: 'flex-end',
        zIndex: 2,
    },
    lid: {
        width: 70,
        height: 8,
        borderRadius: 4,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 2,
        elevation: 3,
    },
    handle: {
        width: 22,
        height: 5,
        backgroundColor: 'rgba(0,0,0,0.25)',
        borderTopLeftRadius: 3,
        borderTopRightRadius: 3,
        position: 'absolute',
        top: -5,
    },
    body: {
        width: 60,
        height: 70,
        borderBottomLeftRadius: 8,
        borderBottomRightRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
        marginTop: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
        elevation: 5,
    },
    bodyInner: {
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(255,255,255,0.15)',
        borderBottomLeftRadius: 8,
        borderBottomRightRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emoji: {
        fontSize: 26,
    },
    nameText: {
        fontSize: 10,
        fontWeight: '700',
        color: '#555',
        marginTop: 8,
        textAlign: 'center',
    }
});

// --- Main App Component ---
export default function Index() {
    const [permission, requestPermission] = useCameraPermissions();
    const [showCamera, setShowCamera] = useState(false);
    const [imageUri, setImageUri] = useState<string | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [result, setResult] = useState<AIResponse | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [requestsUsed, setRequestsUsed] = useState(0);
    const [openBin, setOpenBin] = useState<string | null>(null);

    const cameraRef = useRef<CameraView>(null);

    const handleOpenCamera = async () => {
        if (!permission) return;
        if (!permission.granted) {
            const { granted } = await requestPermission();
            if (!granted) {
                setErrorMsg('Se requieren permisos de cámara para tomar fotos.');
                return;
            }
        }
        setShowCamera(true);
    };

    const handleTakePicture = async () => {
        if (cameraRef.current) {
            try {
                const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
                if (photo && photo.uri) {
                    setShowCamera(false);
                    setImageUri(photo.uri);
                    analyzeImage(photo.uri);
                }
            } catch (e) {
                setErrorMsg('Error al tomar la foto.');
                setShowCamera(false);
            }
        }
    };

    const handleOpenGallery = async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            setErrorMsg('Se requieren permisos de galería para seleccionar fotos.');
            return;
        }

        const pickerResult = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            quality: 0.7,
        });

        if (!pickerResult.canceled && pickerResult.assets && pickerResult.assets.length > 0) {
            const uri = pickerResult.assets[0].uri;
            setImageUri(uri);
            analyzeImage(uri);
        }
    };

    const analyzeImage = async (uri: string) => {
        setIsAnalyzing(true);
        setErrorMsg(null);
        setResult(null);

        try {
            const data = await classifyWasteImage(uri);
            setResult(data);
            setRequestsUsed(prev => prev + 1);
            
            // Publicar al broker MQTT → ESP8266 activa el servo correspondiente
            publishCategory(data.categoria);
            
            // Animación visual de la caneca en la UI
            setOpenBin(data.categoria);
            setTimeout(() => {
                setOpenBin(null);
            }, 3000); // Mismo tiempo que el servo del ESP8266

        } catch (error: any) {
            setErrorMsg(error.message || 'Error al analizar la imagen. Verifica tu conexión.');
        } finally {
            setIsAnalyzing(false);
        }
    };

    const resetAll = () => {
        setImageUri(null);
        setResult(null);
        setErrorMsg(null);
        setShowCamera(false);
        setOpenBin(null);
    };

    if (showCamera) {
        return (
            <View style={styles.cameraContainer}>
                <CameraView ref={cameraRef} style={styles.camera} facing="back" />
                <View style={styles.cameraControls}>
                    <TouchableOpacity style={styles.closeButton} onPress={() => setShowCamera(false)}>
                        <Text style={styles.closeButtonText}>✕ Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.captureButton} onPress={handleTakePicture} />
                    <View style={{ width: 80 }} />
                </View>
            </View>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar style="auto" />
            <ScrollView contentContainerStyle={styles.scrollContent}>

                <View style={styles.header}>
                    <Text style={styles.title}>Reciclaje ♻️</Text>
                    <Text style={styles.subtitle}>Clasifica tus residuos con IA</Text>

                    {result?.tokenUsage && (
                        <View style={styles.statsContainer}>
                            <Text style={styles.statsText}>
                                🪙 Tokens usados: <Text style={styles.statsValue}>{result.tokenUsage.totalTokens}</Text>
                            </Text>
                            <Text style={styles.statsText}>
                                📸 Límite: <Text style={styles.statsValue}>~{1500 - requestsUsed} imgs / día</Text>
                            </Text>
                        </View>
                    )}
                </View>

                {/* Always show the 4 bins at the top for a beautiful UI */}
                <View style={styles.binsRow}>
                    {Object.values(CATEGORIES)
                        .filter(cat => cat.id !== 'desconocido')
                        .map(cat => (
                            <AnimatedBin
                                key={cat.id}
                                color={cat.color}
                                name={cat.name}
                                emoji={cat.defaultEmoji}
                                isOpen={openBin === cat.id}
                            />
                        ))}
                </View>

                {!imageUri ? (
                    <View style={styles.actionsContainer}>
                        <View style={styles.illustrationPlaceholder}>
                            <Text style={styles.illustrationText}>📸 Sube o toma una foto del residuo</Text>
                        </View>

                        <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleOpenCamera}>
                            <Text style={styles.buttonText}>📷  Tomar Foto</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.button, styles.secondaryButton]} onPress={handleOpenGallery}>
                            <Text style={[styles.buttonText, { color: '#333' }]}>🖼️  Abrir Galería</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.resultContainer}>
                        <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />

                        {isAnalyzing && (
                            <View style={styles.loadingContainer}>
                                <ActivityIndicator size="large" color="#2196F3" />
                                <Text style={styles.loadingText}>Analizando residuo...</Text>
                            </View>
                        )}

                        {errorMsg && (
                            <View style={styles.errorContainer}>
                                <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
                                <TouchableOpacity style={styles.retryButton} onPress={() => analyzeImage(imageUri)}>
                                    <Text style={styles.retryButtonText}>Reintentar</Text>
                                </TouchableOpacity>
                            </View>
                        )}

                        {result && CATEGORIES[result.categoria] && (
                            <View style={[styles.card, { backgroundColor: CATEGORIES[result.categoria].color }]}>
                                <View style={styles.cardHeader}>
                                    <Text style={styles.emoji}>{result.emoji}</Text>
                                    <Text style={styles.categoryName}>{result.nombre}</Text>
                                </View>

                                <View style={styles.cardContent}>
                                    <Text style={styles.sectionTitle}>¿Por qué?</Text>
                                    <Text style={styles.cardText}>{result.explicacion}</Text>

                                    <View style={styles.divider} />

                                    <Text style={styles.sectionTitle}>¿Qué hacer?</Text>
                                    <Text style={styles.cardText}>{result.instruccion}</Text>
                                </View>
                            </View>
                        )}

                        {!isAnalyzing && (
                            <TouchableOpacity style={styles.resetButton} onPress={resetAll}>
                                <Text style={styles.resetButtonText}>Analizar otra imagen</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F7FAFC',
    },
    scrollContent: {
        padding: 20,
        flexGrow: 1,
        justifyContent: 'center',
    },
    header: {
        alignItems: 'center',
        marginBottom: 20,
        marginTop: 10,
    },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        color: '#2D3748',
        marginBottom: 4,
    },
    subtitle: {
        fontSize: 15,
        color: '#718096',
        marginBottom: 10,
    },
    statsContainer: {
        backgroundColor: '#EBF8FF',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 20,
        alignItems: 'center',
        width: '100%',
        marginTop: 8,
        flexDirection: 'row',
        justifyContent: 'space-around',
    },
    statsText: {
        fontSize: 12,
        color: '#2B6CB0',
        fontWeight: '500',
    },
    statsValue: {
        fontWeight: '800',
        color: '#2A4365',
    },
    binsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'flex-end',
        paddingVertical: 18,
        paddingHorizontal: 10,
        marginBottom: 30,
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        elevation: 3,
        width: '100%',
    },
    actionsContainer: {
        alignItems: 'center',
        width: '100%',
    },
    illustrationPlaceholder: {
        width: '100%',
        height: 180,
        backgroundColor: '#EDF2F7',
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
        borderWidth: 2,
        borderColor: '#CBD5E0',
        borderStyle: 'dashed',
    },
    illustrationText: {
        fontSize: 15,
        color: '#A0AEC0',
        fontWeight: '500',
    },
    button: {
        width: '100%',
        paddingVertical: 18,
        borderRadius: 16,
        alignItems: 'center',
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
        elevation: 2,
    },
    primaryButton: {
        backgroundColor: '#3182CE',
    },
    secondaryButton: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    buttonText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#FFF',
    },
    resultContainer: {
        alignItems: 'center',
        width: '100%',
    },
    previewImage: {
        width: 180,
        height: 180,
        borderRadius: 24,
        marginBottom: 20,
        borderWidth: 4,
        borderColor: '#FFF',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
    },
    loadingContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 20,
        backgroundColor: '#FFF',
        borderRadius: 16,
        marginBottom: 20,
        width: '100%',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
        elevation: 1,
    },
    loadingText: {
        marginLeft: 12,
        fontSize: 16,
        color: '#3182CE',
        fontWeight: '600',
    },
    errorContainer: {
        backgroundColor: '#FED7D7',
        padding: 16,
        borderRadius: 12,
        width: '100%',
        marginBottom: 20,
        alignItems: 'center',
    },
    errorText: {
        color: '#C53030',
        fontSize: 14,
        marginBottom: 12,
        textAlign: 'center',
        fontWeight: '500',
    },
    retryButton: {
        backgroundColor: '#E53E3E',
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
    },
    retryButtonText: {
        color: '#FFF',
        fontWeight: 'bold',
    },
    card: {
        width: '100%',
        borderRadius: 24,
        padding: 24,
        marginBottom: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
        elevation: 6,
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 20,
    },
    emoji: {
        fontSize: 42,
        marginRight: 16,
        backgroundColor: 'rgba(255,255,255,0.2)',
        padding: 10,
        borderRadius: 16,
    },
    categoryName: {
        fontSize: 24,
        fontWeight: '900',
        color: '#FFF',
        flex: 1,
        letterSpacing: -0.5,
    },
    cardContent: {
        backgroundColor: 'rgba(255,255,255,0.15)',
        borderRadius: 16,
        padding: 20,
    },
    sectionTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: 'rgba(255,255,255,0.9)',
        marginBottom: 8,
        textTransform: 'uppercase',
        letterSpacing: 1.2,
    },
    cardText: {
        fontSize: 16,
        color: '#FFF',
        lineHeight: 24,
        fontWeight: '500',
    },
    divider: {
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.25)',
        marginVertical: 16,
    },
    resetButton: {
        paddingVertical: 16,
        paddingHorizontal: 32,
        borderRadius: 16,
        backgroundColor: '#E2E8F0',
        width: '100%',
        alignItems: 'center',
    },
    resetButtonText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#4A5568',
    },
    cameraContainer: {
        flex: 1,
        backgroundColor: '#000',
    },
    camera: {
        flex: 1,
    },
    cameraControls: {
        position: 'absolute',
        bottom: 0,
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 50,
        paddingTop: 30,
        paddingHorizontal: 40,
        backgroundColor: 'rgba(0,0,0,0.6)',
    },
    closeButton: {
        padding: 10,
        backgroundColor: 'rgba(255,255,255,0.2)',
        borderRadius: 20,
    },
    closeButtonText: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: 'bold',
    },
    captureButton: {
        width: 76,
        height: 76,
        borderRadius: 38,
        backgroundColor: '#FFF',
        borderWidth: 6,
        borderColor: 'rgba(255,255,255,0.4)',
    },
});
