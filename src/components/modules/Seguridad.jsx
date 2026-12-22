import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Polyline } from 'react-leaflet';
import L from 'leaflet';
import {
    ShieldAlert,
    PhoneCall,
    LocateFixed,
    Users,
    FileText,
    Copy,
    Check,
    Navigation, CarTaxiFront, X, WifiOff, CheckCircle2
} from 'lucide-react';
import { useViaje } from '../../context/ViajeContext';

const STORAGE_UBICACIONES_KEY = 'viaje_ubicaciones';
const STORAGE_PENDIENTE_KEY = 'viaje_ubicacion_pendiente'
const CENTRO_DEFAULT = [19.4326, -99.1332];


// Controla flyTo / fitBounds solo cuando el usuario lo dispara explícitamente
const ControlMapa = ({ target, disparoCentro, boundsGrupo, disparoBounds }) => {
    const map = useMap();

    useEffect(() => {
        if (disparoCentro > 0 && Array.isArray(target) && target.length === 2) {
            map.flyTo(target, 15, { duration: 1.1 });
        }
    }, [disparoCentro, target, map]);

    useEffect(() => {
        if (disparoBounds > 0 && Array.isArray(boundsGrupo) && boundsGrupo.length > 0) {
            if (boundsGrupo.length === 1) {
                map.flyTo(boundsGrupo[0], 15, { duration: 1.1 });
            } else {
                map.fitBounds(boundsGrupo, { padding: [45, 45], maxZoom: 15 });
            }
        }
    }, [disparoBounds, boundsGrupo, map]);

    return null;
};

// Creador de pines personalizados con el avatar o inicial del integrante
const crearPinAvatar = (participante, esActivo) => {
    const inicial = (participante.apodo || participante.nombre || 'U').charAt(0).toUpperCase();
    const bordeColor = esActivo ? '#10b981' : '#f59e0b';

    const contenido = participante.fotoPerfil
        ? `<img src="${participante.fotoPerfil}" alt="${inicial}" style="width:100%;height:100%;object-fit:cover;border-radius:9999px;" />`
        : `<span style="color:${bordeColor};font-weight:900;font-size:13px;">${inicial}</span>`;

    return L.divIcon({
        className: 'custom-avatar-pin',
        html: `
            <div style="
                width: 38px;
                height: 38px;
                border-radius: 9999px;
                background-color: #18181b;
                border: 3px solid ${bordeColor};
                box-shadow: 0 4px 12px rgba(0,0,0,0.6);
                display: flex;
                align-items: center;
                justify-content: center;
                overflow: hidden;
            ">
                ${contenido}
            </div>
        `,
        iconSize: [38, 38],
        iconAnchor: [19, 38],
        popupAnchor: [0, -38],
    });
};

const crearPinPuntoBase = (punto) => {
    const esHospedaje = punto.tipo === 'hospedaje';
    const color = esHospedaje ? '#38bdf8' : '#f59e0b';
    const simbolo = esHospedaje ? '🏠' : '📍';

    return L.divIcon({
        className: 'custom-punto-pin',
        html: `
            <div style="
                width: 34px;
                height: 34px;
                border-radius: 12px;
                background-color: #18181b;
                border: 2.5px solid ${color};
                box-shadow: 0 4px 12px rgba(0,0,0,0.6);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 15px;
            ">
                ${simbolo}
            </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 34],
        popupAnchor: [0, -34],
    });
};

// Separa visualmente marcadores (puntos base y/o GPS) que están a menos de ~25 metros
const obtenerPosicionVisualMarcador = (lat, lng, claveActual, todosLosMarcadores) => {
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;

    const cercanos = todosLosMarcadores.filter((item) => {
        if (typeof item.lat !== 'number' || typeof item.lng !== 'number') return false;
        const dLat = Math.abs(item.lat - lat);
        const dLng = Math.abs(item.lng - lng);
        return dLat < 0.00025 && dLng < 0.00025; // ~25 metros
    });

    if (cercanos.length <= 1) {
        return [lat, lng];
    }

    const idx = cercanos.findIndex((item) => item.clave === claveActual);
    if (idx < 0) return [lat, lng];

    const angulo = (2 * Math.PI * idx) / cercanos.length;
    const radio = 0.00014; // ~15 metros de separación visual

    return [
        lat + radio * Math.cos(angulo),
        lng + radio * Math.sin(angulo),
    ];
};

const calcularDistanciaMetros = (lat1, lng1, lat2, lng2) => {
    if (
        typeof lat1 !== 'number' ||
        typeof lng1 !== 'number' ||
        typeof lat2 !== 'number' ||
        typeof lng2 !== 'number'
    ) {
        return null;
    }

    const radioTierraMetros = 6371000;
    const aRadianes = (grados) => (grados * Math.PI) / 180;

    const dLat = aRadianes(lat2 - lat1);
    const dLng = aRadianes(lng2 - lng1);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(aRadianes(lat1)) *
        Math.cos(aRadianes(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(radioTierraMetros * c);
};

const formatearDistancia = (metros) => {
    if (typeof metros !== 'number' || Number.isNaN(metros)) return '';
    if (metros < 1000) return `${metros} m`;
    return `${(metros / 1000).toFixed(1)} km`;
};



const extraerBaseNumericaCalle = (nombreCalle) => {
    const match = String(nombreCalle || '').match(/\b(\d{1,4})\b/);
    return match ? match[1] : '';
};

const obtenerCallesTransversales = async (lat, lng, callePrincipal) => {
    if (!callePrincipal) return [];

    const offsets = [
        [0.0006, 0],
        [-0.0006, 0],
        [0, 0.00075],
        [0, -0.00075],
        [0.0011, 0],
        [-0.0011, 0],
        [0, 0.0013],
        [0, -0.0013],
    ];

    const principalNorm = callePrincipal.trim().toLowerCase();
    const basePrincipal = extraerBaseNumericaCalle(callePrincipal);
    const encontradas = new Set();

    const esCalleValida = (nombre) => {
        if (!nombre) return false;
        const limpio = nombre.trim();
        const norm = limpio.toLowerCase();
        if (norm === principalNorm) return false;

        // Evita calles paralelas con el mismo número base (ej. 461b vs 461a)
        const baseCand = extraerBaseNumericaCalle(limpio);
        if (basePrincipal && baseCand && basePrincipal === baseCand) return false;

        return true;
    };

    const fetchConTimeout = async (url, options = {}, ms = 2500) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ms);
        try {
            const res = await fetch(url, { ...options, signal: controller.signal });
            clearTimeout(timer);
            return res;
        } catch {
            clearTimeout(timer);
            return null;
        }
    };

    // 1. Intento rápido con Photon
    for (const [dLat, dLng] of offsets) {
        if (encontradas.size >= 2) break;
        const res = await fetchConTimeout(
            `https://photon.komoot.io/reverse?lat=${lat + dLat}&lon=${lng + dLng}`,
            {},
            2200
        );
        if (!res || !res.ok) continue;

        try {
            const data = await res.json();
            const props = data?.features?.[0]?.properties || {};
            const via = (props.street || '').trim();
            if (esCalleValida(via)) {
                encontradas.add(via);
            }
        } catch {
            // Ignora parseo fallido en un offset puntual
        }
    }

    // 2. Respaldo con Nominatim si faltan transversales
    if (encontradas.size < 2) {
        for (const [dLat, dLng] of offsets.slice(0, 4)) {
            if (encontradas.size >= 2) break;
            const res = await fetchConTimeout(
                `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat + dLat}&lon=${lng + dLng}&zoom=17`,
                { headers: { 'Accept-Language': 'es' } },
                2500
            );
            if (!res || !res.ok) continue;

            try {
                const data = await res.json();
                const via = (data?.address?.road || '').trim();
                if (esCalleValida(via)) {
                    encontradas.add(via);
                }
            } catch {
                // Ignora parseo fallido en un offset puntual
            }
        }
    }

    return Array.from(encontradas).slice(0, 2);
};

const obtenerDireccionDesdeCoords = async (lat, lng) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return '';

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    try {
        const respuesta = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
            {
                headers: { 'Accept-Language': 'es' },
                signal: controller.signal,
            }
        );
        clearTimeout(timeoutId);
        if (!respuesta.ok) return '';

        const data = await respuesta.json();
        const addr = data?.address || {};
        const calle = addr.road || '';
        const altura = addr.house_number || '';

        let calleConReferencia = [calle, altura].filter(Boolean).join(' ');

        if (calle && !altura) {
            const transversales = await obtenerCallesTransversales(lat, lng, calle);
            if (transversales.length === 2) {
                calleConReferencia = `${calle} e/ ${transversales[0]} y ${transversales[1]}`;
            } else if (transversales.length === 1) {
                calleConReferencia = `${calle} esq. ${transversales[0]}`;
            }
        }

        // Deduplicamos barrio, localidad y partido/provincia
        const rawPartes = [
            calleConReferencia,
            addr.neighbourhood,
            addr.suburb,
            addr.town || addr.city || addr.village,
            (addr.state_district || addr.county || '').replace(/^Partido de\s+/i, ''),
            addr.state,
        ].filter(Boolean);

        const partesUnicas = [];
        const vistas = new Set();
        for (const p of rawPartes) {
            const limpio = p.trim();
            const clave = limpio.toLowerCase();
            if (limpio && !vistas.has(clave)) {
                vistas.add(clave);
                partesUnicas.push(limpio);
            }
        }

        return (
            partesUnicas.join(', ') ||
            data?.display_name?.split(',').slice(0, 4).join(',').trim() ||
            ''
        );
    } catch {
        clearTimeout(timeoutId);
        return '';
    }
};
export const formatearAntiguedadSenal = (ubi) => {
    if (!ubi) return 'Sin señal';
    const horaStr = ubi.hora || '';
    if (typeof ubi.actualizadoEn !== 'number') {
        return horaStr || 'Sin hora';
    }
    const mins = Math.max(0, Math.floor((Date.now() - ubi.actualizadoEn) / 60000));
    if (mins < 1) return horaStr ? `En Linea · ${horaStr}` : 'En Linea';
    if (mins < 10) return horaStr ? `Hace ${mins} min · ${horaStr}` : `Hace ${mins} min`;
    return horaStr ? `⚠️ Hace ${mins} min · ${horaStr}` : `⚠️ Hace ${mins} min`;
};
const extraerPrimerNumero = (tel = '') => {
    const texto = String(tel).trim();
    if (!texto) return '';

    const porSeparador = texto
        .split(/\s*(?:[\/,|;\n]|\s-\s|\s+[oy]\s+|(?=\+\d))\s*/i)[0]
        ?.trim() || '';

    const matchTelefono = porSeparador.match(/^\+?\d(?:[\d\s\-()]{5,17}\d)?/);
    return matchTelefono ? matchTelefono[0] : porSeparador;
};

const limpiarTelefono = (tel = '') => extraerPrimerNumero(tel).replace(/[^\d+]/g, '');
const limpiarWhatsapp = (tel = '') => extraerPrimerNumero(tel).replace(/\D/g, '');

// 1. Helper para obtener los datos de emergencia familiar de forma segura
const obtenerContactoFamiliar = (usuario) => {
    const asistencia = usuario?.asistencia || {};
    return {
        nombre: asistencia.contactoEmergenciaNombre || usuario?.contactoEmergenciaNombre || '',
        telefono: asistencia.contactoEmergenciaTelefono || usuario?.contactoEmergenciaTelefono || ''
    };
};

const obtenerRespaldoLocal = (tipo) => {
    const clave =
        tipo === 'comprobante'
            ? 'viajando_respaldo_comprobante'
            : tipo === 'documento'
                ? 'viajando_respaldo_documento'
                : null;

    if (!clave) return '';

    try {
        return localStorage.getItem(clave) || '';
    } catch (error) {
        console.warn(`No se pudo leer respaldo local de ${tipo}:`, error);
        return '';
    }
};

const SeguridadYMapaSection = () => {
    const contextoViaje = useViaje();
    const {
        viajeState,
        participantes = [],
        ubicaciones: ubicacionesContexto = {},
        puntosBase = [],
        agregarPuntoBase,
        eliminarPuntoBase,
    } = contextoViaje;
    const actualizarUbicacionContexto = contextoViaje.actualizarUbicacionIntegrante;


   const asistencia = viajeState?.usuario?.asistencia || {};

    const aseguradora = asistencia.aseguradora?.trim() || '';
    const numeroPoliza = asistencia.numeroPoliza?.trim() || '';
    const telefono24hs = asistencia.telefono24hs?.trim() || '';
    const whatsapp = asistencia.whatsapp?.trim() || '';

    const comprobanteUrl = asistencia.comprobanteUrl || '';
    const documentoUrl = asistencia.documentoUrl || '';

    const usuarioActivo = viajeState?.usuario || participantes[0] || {};
    const { nombre: contactoNombre, telefono: contactoTelefono } = obtenerContactoFamiliar(usuarioActivo);

    const tieneSeguroCargado = Boolean(aseguradora || numeroPoliza || telefono24hs || whatsapp);
    const tieneContactoCargado = Boolean(contactoNombre || contactoTelefono);

    const [ubicacionesLocales, setUbicacionesLocales] = useState(() => {
        try {
            const guardadas = localStorage.getItem(STORAGE_UBICACIONES_KEY);
            return guardadas ? JSON.parse(guardadas) : {};
        } catch {
            return {};
        }
    });

    // Combina respaldo local y ubicaciones compartidas en viajeState
    const ubicaciones = useMemo(() => {
        const compartidas = viajeState?.ubicaciones;
        if (compartidas && typeof compartidas === 'object') {
            return { ...ubicacionesLocales, ...compartidas };
        }
        return ubicacionesLocales;
    }, [viajeState?.ubicaciones, ubicacionesLocales]);

    const coordsActivas = useMemo(() => {
        return participantes
            .map((p) => ubicaciones[p.id])
            .filter((u) => u && typeof u.lat === 'number' && typeof u.lng === 'number')
            .map((u) => [u.lat, u.lng]);
    }, [participantes, ubicaciones]);

    const [centroMapa, setCentroMapa] = useState(() => coordsActivas[0] || CENTRO_DEFAULT);
    const [disparoCentro, setDisparoCentro] = useState(0);
    const [disparoBounds, setDisparoBounds] = useState(0);
    const [integranteSeleccionado, setIntegranteSeleccionado] = useState(null);
    const [cargandoGPS, setCargandoGPS] = useState(false);
    const [estadoGPS, setEstadoGPS] = useState('');
    const [copiadoPoliza, setCopiadoPoliza] = useState(false);
    const [mostrarInfoPoliza, setMostrarInfoPoliza] = useState(false);

    const [nombrePunto, setNombrePunto] = useState('');
    const [direccionPunto, setDireccionPunto] = useState('');
    const [tipoPunto, setTipoPunto] = useState('hospedaje');
    const [guardandoPunto, setGuardandoPunto] = useState(false);

    const [confirmarBorrarPuntoId, setConfirmarBorrarPuntoId] = useState(null);

    const [opcionMePerdi, setOpcionMePerdi] = useState(null); // null | 'yendo' | 'quedarse'
    const [destinoElegidoId, setDestinoElegidoId] = useState(null);
    const [verPuntosSeguros, setVerPuntosSeguros] = useState(false);

    const [, setTick] = useState(0);



    


    const [fotoModalUrl, setFotoModalUrl] = useState(null);
    const [fotoModalTitulo, setFotoModalTitulo] = useState('');


    const todosLosMarcadores = useMemo(() => {
        const deParticipantes = participantes
            .map((p) => {
                const ubi = ubicaciones[p.id];
                if (!ubi || typeof ubi.lat !== 'number' || typeof ubi.lng !== 'number') return null;
                return { clave: `user_${p.id}`, lat: ubi.lat, lng: ubi.lng };
            })
            .filter(Boolean);

        const dePuntos = puntosBase
            .map((punto) => {
                if (typeof punto?.lat !== 'number' || typeof punto?.lng !== 'number') return null;
                return { clave: `punto_${punto.id}`, lat: punto.lat, lng: punto.lng };
            })
            .filter(Boolean);

        return [...deParticipantes, ...dePuntos];
    }, [participantes, ubicaciones, puntosBase]);

    const miId = viajeState?.usuario?.id || participantes[0]?.id || 'usuario_actual';
    const miUbicacion = ubicaciones[miId] || null;

    const puntosConDistancia = useMemo(() => {
        return puntosBase
            .map((punto) => {
                const distancia =
                    miUbicacion && typeof miUbicacion.lat === 'number'
                        ? calcularDistanciaMetros(
                            miUbicacion.lat,
                            miUbicacion.lng,
                            punto.lat,
                            punto.lng
                        )
                        : null;
                return { ...punto, distancia };
            })
            .sort((a, b) => {
                if (a.distancia === null) return 1;
                if (b.distancia === null) return -1;
                return a.distancia - b.distancia;
            });
    }, [puntosBase, miUbicacion]);

    const puntoMasCercano = puntosConDistancia[0] || null;
    const hospedajeMasCercano = useMemo(
        () => puntosConDistancia.find((p) => p.tipo === 'hospedaje') || null,
        [puntosConDistancia]
    );

    const handleGuardarPuntoActual = () => {
        const nombreLimpio = nombrePunto.trim();
        if (!nombreLimpio) {
            setEstadoGPS('Escribí un nombre para el lugar (ej: Hospedaje o Punto de encuentro).');
            return;
        }
        if (!navigator.geolocation) {
            setEstadoGPS('Este dispositivo no soporta geolocalización.');
            return;
        }

        setGuardandoPunto(true);
        setEstadoGPS('');

        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const { latitude, longitude } = pos.coords;
                try {
                    const direccionFinal =
                        direccionPunto.trim() ||
                        (await obtenerDireccionDesdeCoords(latitude, longitude));

                    if (typeof agregarPuntoBase === 'function') {
                        await agregarPuntoBase({
                            nombre: nombreLimpio,
                            direccion: direccionFinal,
                            tipo: tipoPunto,
                            lat: latitude,
                            lng: longitude,
                        });
                    }
                    setNombrePunto('');
                    setDireccionPunto('');
                    setCentroMapa([latitude, longitude]);
                    setDisparoCentro((n) => n + 1);
                    setEstadoGPS(
                        direccionFinal
                            ? `Guardaste "${nombreLimpio}" (${direccionFinal}).`
                            : `Guardaste "${nombreLimpio}" en el mapa para todo el grupo.`
                    );
                } catch {
                    setEstadoGPS('No se pudo guardar el punto. Revisá la conexión.');
                } finally {
                    setGuardandoPunto(false);
                }
            },
            () => {
                setGuardandoPunto(false);
                setEstadoGPS('No se pudo obtener tu GPS para guardar el lugar.');
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
        );
    };

    const handleActualizarMiUbicacion = () => {
        if (!navigator.geolocation) {
            setEstadoGPS('Este dispositivo no soporta geolocalización.');
            return;
        }

        setCargandoGPS(true);
        setEstadoGPS('');

        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const { latitude, longitude, accuracy } = pos.coords;
                const idActual = viajeState?.usuario?.id || participantes[0]?.id || 'usuario_actual';
                const ubiPrevia = ubicaciones[idActual] || {};

                const payloadUbicacion = {
                    ...ubiPrevia,
                    lat: latitude,
                    lng: longitude,
                    precision: Math.round(accuracy || 0),
                    hora: new Date().toLocaleTimeString('es-AR', {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                    actualizadoEn: Date.now(),
                    estadoAlerta: ubiPrevia.estadoAlerta || 'normal',
                    destinoNombre: ubiPrevia.destinoNombre || '',
                    rescatistaId: ubiPrevia.rescatistaId || '',
                    rescatistaNombre: ubiPrevia.rescatistaNombre || '',
                };

                await guardarYSincronizarUbicacion(payloadUbicacion);

                setCentroMapa([latitude, longitude]);
                setDisparoCentro((n) => n + 1);
                setIntegranteSeleccionado(idActual);
                setCargandoGPS(false);
                setEstadoGPS(`Ubicación reportada a las ${payloadUbicacion.hora} hs.`);
            },
            () => {
                setCargandoGPS(false);
                setEstadoGPS('No se pudo obtener el GPS. Revisá los permisos de ubicación.');
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
        );
    };

    const handleSeleccionarIntegrante = (participante) => {
        const ubi = ubicaciones[participante.id];
        setIntegranteSeleccionado(participante.id);
        if (ubi && typeof ubi.lat === 'number' && typeof ubi.lng === 'number') {
            setCentroMapa([ubi.lat, ubi.lng]);
            setDisparoCentro((n) => n + 1);
            setEstadoGPS(
                `Viendo a ${participante.apodo || participante.nombre || 'Viajero'} (${ubi.hora} hs).`
            );
        } else {
            setEstadoGPS(
                `${participante.apodo || participante.nombre || 'Viajero'} aún no reportó su GPS.`
            );
        }
    };

    const handleVerTodoElGrupo = () => {
        if (coordsActivas.length === 0) {
            setEstadoGPS('Nadie reportó GPS todavía para encuadrar en el mapa.');
            return;
        }
        setDisparoBounds((n) => n + 1);
        setEstadoGPS(`Mostrando ${coordsActivas.length} integrante(s) con GPS activo.`);
    };

    const handleCopiarPoliza = async () => {
        const partes = [aseguradora, numeroPoliza].filter(Boolean);
        if (partes.length === 0) return;

        const texto = aseguradora && numeroPoliza
            ? `${aseguradora} - Póliza: ${numeroPoliza}`
            : partes.join(' - ');

        try {
            await navigator.clipboard.writeText(texto);
            setCopiadoPoliza(true);
            setTimeout(() => setCopiadoPoliza(false), 2000);
        } catch {
            setCopiadoPoliza(false);
        }
    };


    const handleEliminarPunto = async (puntoId) => {
        if (!puntoId) return;
        if (confirmarBorrarPuntoId !== puntoId) {
            setConfirmarBorrarPuntoId(puntoId);
            return;
        }

        setConfirmarBorrarPuntoId(null);
        if (typeof eliminarPuntoBase === 'function') {
            try {
                await eliminarPuntoBase(puntoId);
                setEstadoGPS('Ubicación eliminada del viaje.');
            } catch {
                setEstadoGPS('No se pudo eliminar la ubicación. Revisá la conexión.');
            }
        }
    };

    const [online, setOnline] = useState(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true
    );
    const [tienePendienteSync, setTienePendienteSync] = useState(() => {
        try {
            return Boolean(localStorage.getItem(STORAGE_PENDIENTE_KEY));
        } catch {
            return false;
        }
    });
    const [modoPerdidoAbierto, setModoPerdidoAbierto] = useState(false);
    const [taxiCardPunto, setTaxiCardPunto] = useState(null);

    const guardarYSincronizarUbicacion = useCallback(
        async (payloadUbicacion) => {
            setUbicacionesLocales((prev) => {
                const siguientes = { ...prev, [miId]: payloadUbicacion };
                try {
                    localStorage.setItem(STORAGE_UBICACIONES_KEY, JSON.stringify(siguientes));
                } catch {
                    // Ignorar errores de storage
                }
                return siguientes;
            });

            if (typeof actualizarUbicacionContexto === 'function') {
                try {
                    await actualizarUbicacionContexto(miId, payloadUbicacion);
                    try {
                        localStorage.removeItem(STORAGE_PENDIENTE_KEY);
                    } catch {
                        // Ignorar errores de storage
                    }
                    setTienePendienteSync(false);
                    return true;
                } catch {
                    try {
                        localStorage.setItem(
                            STORAGE_PENDIENTE_KEY,
                            JSON.stringify({ id: miId, payload: payloadUbicacion })
                        );
                        setTienePendienteSync(true);
                    } catch {
                        // Ignorar errores de storage
                    }
                    return false;
                }
            }
            return false;
        },
        [miId, actualizarUbicacionContexto]
    );

    useEffect(() => {
        const handleOnline = async () => {
            setOnline(true);
            try {
                const raw = localStorage.getItem(STORAGE_PENDIENTE_KEY);
                if (raw && typeof actualizarUbicacionContexto === 'function') {
                    const parsed = JSON.parse(raw);
                    if (parsed?.id && parsed?.payload) {
                        await actualizarUbicacionContexto(parsed.id, parsed.payload);
                        localStorage.removeItem(STORAGE_PENDIENTE_KEY);
                        setTienePendienteSync(false);
                        setEstadoGPS('Conexión recuperada: tu ubicación se envió al grupo.');
                    }
                }
            } catch {
                // Queda pendiente para el próximo reintento cuando haya red
            }
        };

        const handleOffline = () => setOnline(false);

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [actualizarUbicacionContexto]);

    const reportarPosicionYEstado = (estadoAlerta = 'normal', destinoNombre = '') => {
        if (!navigator.geolocation) {
            setEstadoGPS('Este dispositivo no soporta geolocalización.');
            return;
        }

        setCargandoGPS(true);
        setEstadoGPS('');

        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                const { latitude, longitude, accuracy } = pos.coords;
                const payloadUbicacion = {
                    lat: latitude,
                    lng: longitude,
                    precision: Math.round(accuracy || 0),
                    hora: new Date().toLocaleTimeString('es-AR', {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                    actualizadoEn: Date.now(),
                    estadoAlerta,
                    destinoNombre,
                };

                const sincronizado = await guardarYSincronizarUbicacion(payloadUbicacion);

                setCentroMapa([latitude, longitude]);
                setDisparoCentro((n) => n + 1);
                setIntegranteSeleccionado(miId);
                setCargandoGPS(false);

                if (estadoAlerta === 'volviendo_hospedaje') {
                    setEstadoGPS(
                        sincronizado
                            ? `Avisaste al grupo que estás volviendo${destinoNombre ? ` hacia ${destinoNombre}` : ''}.`
                            : 'Sin internet: tu ruta y estado quedaron guardados acá y se enviarán al volver la señal.'
                    );
                } else if (estadoAlerta === 'esperando_rescate') {
                    setEstadoGPS(
                        sincronizado
                            ? 'Alerta enviada al grupo con tu ubicación exacta.'
                            : 'Sin internet: tu ubicación quedó guardada acá y se enviará apenas vuelva la señal.'
                    );
                } else {
                    setEstadoGPS(`Ubicación reportada a las ${payloadUbicacion.hora} hs.`);
                }
            },
            async () => {
                setCargandoGPS(false);
                if (miUbicacion && typeof miUbicacion.lat === 'number' && typeof miUbicacion.lng === 'number') {
                    const payloadRespaldo = {
                        ...miUbicacion,
                        hora: new Date().toLocaleTimeString('es-AR', {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                        actualizadoEn: Date.now(),
                        estadoAlerta,
                        destinoNombre,
                    };
                    const sincronizado = await guardarYSincronizarUbicacion(payloadRespaldo);
                    setEstadoGPS(
                        sincronizado
                            ? 'Sin GPS nuevo: se envió tu última ubicación conocida con el estado.'
                            : 'Sin GPS ni red: quedó guardado tu último punto conocido para enviar al volver la señal.'
                    );
                } else {
                    setEstadoGPS('No se pudo obtener el GPS. Revisá los permisos de ubicación.');
                }
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }

        );
    };

    const handleActivarMePerdi = () => {
        setModoPerdidoAbierto(true);
        setOpcionMePerdi(null);
        setVerPuntosSeguros(false);
        setEstadoGPS('Elegí qué vas a hacer para avisar al grupo.');
    };

    const handleYaEstoyBien = async () => {
        setModoPerdidoAbierto(false);
        setOpcionMePerdi(null);
        setDestinoElegidoId(null);
        if (miUbicacion) {
            const payloadNormal = {
                ...miUbicacion,
                hora: new Date().toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit',
                }),
                actualizadoEn: Date.now(),
                estadoAlerta: 'normal',
                destinoNombre: '',
                rescatistaId: '',
                rescatistaNombre: '',
            };
            await guardarYSincronizarUbicacion(payloadNormal);
        }
        setEstadoGPS('Estado normal: ya estás bien.');
    };
    const handleTomarRescate = async (participantePerdido) => {
        const mapaActual =
            typeof ubicaciones !== 'undefined' && ubicaciones
                ? ubicaciones
                : (ubicacionesContexto || {});
        const ubiPerdido = mapaActual[participantePerdido?.id];

        if (!ubiPerdido) {
            setEstadoGPS('No hay ubicación registrada para ese compañero.');
            return;
        }

        const idRescatista = miId || viajeState?.usuario?.id || `rescatista_${Date.now()}`;
        const miPerfil = participantes.find((p) => p.id === idRescatista);
        const miNombre =
            miPerfil?.apodo ||
            miPerfil?.nombre ||
            viajeState?.usuario?.apodo ||
            viajeState?.usuario?.nombre ||
            'Un compañero';

        const payloadActualizado = {
            ...ubiPerdido,
            rescatistaId: idRescatista,
            rescatistaNombre: miNombre,
            actualizadoEn: Date.now(),
        };

        const siguientes = {
            ...mapaActual,
            [participantePerdido.id]: payloadActualizado,
        };

        setUbicacionesLocales(siguientes);
        try {
            localStorage.setItem(STORAGE_UBICACIONES_KEY, JSON.stringify(siguientes));
        } catch {
            // Ignorar errores de storage
        }

        setEstadoGPS(`Vas a buscar a ${participantePerdido.apodo || participantePerdido.nombre || 'tu compañero'}.`);

        if (typeof actualizarUbicacionContexto === 'function') {
            try {
                await actualizarUbicacionContexto(participantePerdido.id, payloadActualizado);
            } catch (err) {
                console.error('Error al sincronizar rescate en Firestore:', err);
                setEstadoGPS('Guardado local; revisá la red para sincronizar con el grupo.');
            }
        }
    };

    const handleCerrarRescateEncontrado = async (participantePerdido) => {
        const mapaActual =
            typeof ubicaciones !== 'undefined' && ubicaciones
                ? ubicaciones
                : (ubicacionesContexto || {});
        const ubiPerdido = mapaActual[participantePerdido?.id];

        if (!ubiPerdido) return;

        const nombrePerdido =
            participantePerdido.apodo || participantePerdido.nombre || 'el compañero';

        const payloadLimpio = {
            ...ubiPerdido,
            estadoAlerta: 'normal',
            destinoNombre: '',
            rescatistaId: '',
            rescatistaNombre: '',
            actualizadoEn: Date.now(),
        };

        const siguientes = {
            ...mapaActual,
            [participantePerdido.id]: payloadLimpio,
        };

        setUbicacionesLocales(siguientes);
        try {
            localStorage.setItem(STORAGE_UBICACIONES_KEY, JSON.stringify(siguientes));
        } catch {
            // Ignorar errores de storage
        }

        setEstadoGPS(`✅ Confirmaste que ya encontraste a ${nombrePerdido}.`);

        if (typeof actualizarUbicacionContexto === 'function') {
            try {
                await actualizarUbicacionContexto(participantePerdido.id, payloadLimpio);
            } catch (err) {
                console.error('Error al cerrar rescate en Firestore:', err);
                setEstadoGPS('Guardado local; revisá la red para sincronizar el cierre con el grupo.');
            }
        }
    };

    const handleCancelarRescate = async (participantePerdido) => {
        const mapaActual =
            typeof ubicaciones !== 'undefined' && ubicaciones
                ? ubicaciones
                : (ubicacionesContexto || {});
        const ubiPerdido = mapaActual[participantePerdido?.id];

        if (!ubiPerdido) return;

        const nombrePerdido =
            participantePerdido.apodo || participantePerdido.nombre || 'el compañero';

        const payloadSinRescatista = {
            ...ubiPerdido,
            estadoAlerta: 'esperando_rescate',
            rescatistaId: '',
            rescatistaNombre: '',
            actualizadoEn: Date.now(),
        };

        const siguientes = {
            ...mapaActual,
            [participantePerdido.id]: payloadSinRescatista,
        };

        setUbicacionesLocales(siguientes);
        try {
            localStorage.setItem(STORAGE_UBICACIONES_KEY, JSON.stringify(siguientes));
        } catch {
            // Ignorar errores de storage
        }

        setEstadoGPS(`Liberaste el rescate de ${nombrePerdido}. Otro compañero ya puede tomarlo.`);

        if (typeof actualizarUbicacionContexto === 'function') {
            try {
                await actualizarUbicacionContexto(participantePerdido.id, payloadSinRescatista);
            } catch (err) {
                console.error('Error al cancelar rescate en Firestore:', err);
                setEstadoGPS('Guardado local; revisá la red para sincronizar con el grupo.');
            }
        }
    };

    const miEstadoAlerta = miUbicacion?.estadoAlerta || 'normal';
    const enModoAlerta =
        modoPerdidoAbierto ||
        miEstadoAlerta === 'volviendo_hospedaje' ||
        miEstadoAlerta === 'esperando_rescate';


    const alertasActivas = useMemo(() => {
        return participantes
            .map((p) => ({ participante: p, ubi: ubicaciones[p.id] }))
            .filter(
                ({ ubi }) =>
                    ubi &&
                    (ubi.estadoAlerta === 'esperando_rescate' ||
                        ubi.estadoAlerta === 'volviendo_hospedaje')
            );
    }, [participantes, ubicaciones]);


    const miUbicacionRef = useRef(miUbicacion);
    miUbicacionRef.current = miUbicacion;

    const alertasRescatePreviasRef = useRef(new Set());

    // 1) Tracking continuo con filtro de 15 m y throttle de 15 s mientras haya alerta activa
    useEffect(() => {
        if (miEstadoAlerta === 'normal' || !navigator.geolocation) return;

        let ultimoEnvio = Date.now();
        let ultimaCoords =
            typeof miUbicacionRef.current?.lat === 'number' &&
                typeof miUbicacionRef.current?.lng === 'number'
                ? {
                    lat: miUbicacionRef.current.lat,
                    lng: miUbicacionRef.current.lng,
                }
                : null;

        const metrosEntrePuntos = (a, b) => {
            const R = 6371000;
            const dLat = ((b.lat - a.lat) * Math.PI) / 180;
            const dLng = ((b.lng - a.lng) * Math.PI) / 180;
            const h =
                Math.sin(dLat / 2) ** 2 +
                Math.cos((a.lat * Math.PI) / 180) *
                Math.cos((b.lat * Math.PI) / 180) *
                Math.sin(dLng / 2) ** 2;
            return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
        };

        const watchId = navigator.geolocation.watchPosition(
            async (pos) => {
                const ahora = Date.now();
                const nueva = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude,
                };

                const pasoTiempo = ahora - ultimoEnvio >= 15000;
                const seMovio =
                    !ultimaCoords || metrosEntrePuntos(ultimaCoords, nueva) >= 15;

                if (!pasoTiempo || !seMovio) return;

                ultimoEnvio = ahora;
                ultimaCoords = nueva;

                const base = miUbicacionRef.current || {};
                await guardarYSincronizarUbicacion({
                    ...base,
                    lat: nueva.lat,
                    lng: nueva.lng,
                    hora: new Date().toLocaleTimeString('es-AR', {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                    actualizadoEn: ahora,
                });
            },
            (err) => {
                console.warn('Error en watchPosition:', err.message);
            },
            {
                enableHighAccuracy: true,
                maximumAge: 10000,
                timeout: 15000,
            }
        );

        return () => {
            navigator.geolocation.clearWatch(watchId);
        };
    }, [miEstadoAlerta, guardarYSincronizarUbicacion]);

    // 3) Vibración cuando entra una alerta nueva de rescate de otro compañero
    useEffect(() => {
        const idsActuales = new Set(
            participantes
                .filter((p) => {
                    const ubi = ubicaciones[p.id];
                    return (
                        ubi?.estadoAlerta === 'esperando_rescate' &&
                        String(p.id) !== String(miId)
                    );
                })
                .map((p) => String(p.id))
        );

        let hayNueva = false;
        idsActuales.forEach((id) => {
            if (!alertasRescatePreviasRef.current.has(id)) {
                hayNueva = true;
            }
        });

        alertasRescatePreviasRef.current = idsActuales;

        if (hayNueva) {
            navigator.vibrate?.([300, 150, 300, 150, 400]);
        }
    }, [ubicaciones, participantes, miId]);

    useEffect(() => {
        if (alertasActivas.length === 0) return;

        const timer = setInterval(() => {
            setTick((t) => t + 1);
        }, 60000);

        return () => clearInterval(timer);
    }, [alertasActivas.length]);

    const destinoActivoObj =
        miEstadoAlerta === 'volviendo_hospedaje'
            ? puntosConDistancia.find(
                (pt) =>
                    pt.id === destinoElegidoId ||
                    pt.nombre === miUbicacion?.destinoNombre
            )
            : null;

    const llegoAlDestino =
        Boolean(destinoActivoObj) &&
        typeof destinoActivoObj.distancia === 'number' &&
        destinoActivoObj.distancia <= 50; // 50 metros

    return (
        <div className="space-y-5 pb-10">
            {/* BANNER SIN CONEXIÓN / COLA PENDIENTE */}
            {(!online || tienePendienteSync) && (
                <div className="bg-amber-500/15 border border-amber-500/40 rounded-2xl px-4 py-2.5 flex items-center gap-2.5 text-amber-200 text-xs">
                    <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                    <p>
                        {!online
                            ? 'Sin conexión: tu GPS y tus puntos guardados siguen funcionando offline. El grupo verá el aviso apenas vuelva la señal.'
                            : 'Tenés un reporte guardado en espera. Se enviará al grupo en cuanto vuelva la conexión.'}
                    </p>
                </div>
            )}
            {/* 1. RADAR SUPERIOR DE INTEGRANTES */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-3xl p-4 space-y-3 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-emerald-400" />
                        <div>
                            <h3 className="text-xs font-extrabold text-emerald-400 uppercase tracking-widest">
                                Radar del Grupo
                            </h3>

                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        {coordsActivas.length > 0 && (
                            <button
                                type="button"
                                onClick={handleVerTodoElGrupo}
                                className="px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-[11px] rounded-xl flex items-center gap-1 transition-all cursor-pointer"
                                title="Encuadrar a todos los integrantes con GPS"
                            >
                                <Users className="w-3.5 h-3.5 text-emerald-400" />
                                Ver grupo
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={handleActualizarMiUbicacion}
                            disabled={cargandoGPS}
                            className="px-3 py-1.5 bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 disabled:opacity-50 text-zinc-950 font-black text-[11px] uppercase tracking-wider rounded-xl shadow-md shadow-emerald-500/15 flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                            <LocateFixed className={`w-3.5 h-3.5 ${cargandoGPS ? 'animate-spin' : ''}`} />
                            {cargandoGPS ? 'Ubicando...' : 'Reportar mi GPS'}
                        </button>

                        <button
                            type="button"
                            onClick={handleActivarMePerdi}
                            className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 font-black text-[11px] uppercase tracking-wider rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                            <Navigation className="w-3.5 h-3.5 text-rose-400" />
                            Me perdí
                        </button>
                    </div>
                </div>



                {/* Fila de Avatares */}
                <div className="flex items-center gap-3 overflow-x-auto py-1">
                    {participantes.map((p, idx) => {
                        const ubi = ubicaciones[p.id];
                        const tieneGPS = Boolean(ubi && typeof ubi.lat === 'number' && typeof ubi.lng === 'number');
                        const seleccionado = integranteSeleccionado === p.id;
                        const inicial = (p.apodo || p.nombre || 'U').charAt(0).toUpperCase();
                        const nombreMostrar = p.apodo || p.nombre || 'Viajero';

                        return (
                            <button
                                key={p.id || idx}
                                type="button"
                                onClick={() => handleSeleccionarIntegrante(p)}
                                className={`flex flex-col items-center gap-1 shrink-0 p-1.5 rounded-2xl transition-all cursor-pointer ${seleccionado
                                    ? 'bg-zinc-800/90 ring-1 ring-emerald-500/50'
                                    : 'hover:bg-zinc-800/40'
                                    }`}
                            >
                                <div className="relative">
                                    <div
                                        className={`w-12 h-12 rounded-full bg-zinc-800 border-2 overflow-hidden flex items-center justify-center text-xs font-black bg-cover bg-center ${tieneGPS
                                            ? 'border-emerald-400 text-emerald-400'
                                            : 'border-zinc-700 text-zinc-400'
                                            }`}
                                        style={{
                                            backgroundImage: p.fotoPerfil ? `url("${p.fotoPerfil}")` : undefined,
                                        }}
                                    >
                                        {!p.fotoPerfil && inicial}
                                    </div>
                                    <span
                                        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-zinc-900 ${tieneGPS ? 'bg-emerald-400' : 'bg-zinc-600'
                                            }`}
                                    />
                                </div>
                                <span className="text-[11px] font-bold text-zinc-200 max-w-[64px] truncate">
                                    {nombreMostrar}
                                </span>
                                <span
                                    className={`text-[9px] font-medium ${tieneGPS ? 'text-emerald-300/90' : 'text-zinc-500'
                                        }`}
                                >
                                    {tieneGPS ? formatearAntiguedadSenal(ubi) : 'Sin GPS'}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {estadoGPS && (
                    <p className="text-[11px] text-emerald-300/90 font-medium">
                        {estadoGPS}
                    </p>
                )}
            </div>

            {/* PANEL MODO REGRESO SEGURO ("ME PERDÍ") */}
            {enModoAlerta && (
                <div className="bg-rose-950/35 border-2 border-rose-500/50 rounded-3xl p-4 sm:p-5 space-y-4 shadow-2xl">
                    {/* Encabezado + Botón 1: Ya estoy bien */}
                    {llegoAlDestino && (
                        <div className="p-3 bg-emerald-500/20 border border-emerald-400/60 rounded-2xl flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-emerald-200">
                                📍 Ya estás a menos de 50 m de {destinoActivoObj.nombre}. ¿Llegaste bien?
                            </span>
                            <button
                                type="button"
                                onClick={handleYaEstoyBien}
                                className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-[11px] rounded-xl cursor-pointer shrink-0"
                            >
                                Ya estoy bien
                            </button>
                        </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-rose-300">
                                Asistencia de grupo
                            </span>
                            <h4 className="text-sm font-black text-white mt-0.5">
                                {opcionMePerdi === 'yendo'
                                    ? 'Elegí a qué punto seguro vas'
                                    : '¿Qué vas a hacer? Avisá al grupo'}
                            </h4>
                        </div>
                        <button
                            type="button"
                            onClick={handleYaEstoyBien}
                            className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-[11px] rounded-xl flex items-center gap-1 cursor-pointer shrink-0"
                        >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ya estoy bien
                        </button>
                    </div>

                    {/* Botones 2 y 3: Decisión principal */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setOpcionMePerdi('yendo');
                            }}
                            className={`py-3 px-3.5 rounded-2xl text-xs font-black border text-left transition-all cursor-pointer space-y-0.5 ${opcionMePerdi === 'yendo'
                                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                : 'bg-zinc-950 hover:bg-zinc-900 text-amber-300 border-amber-500/40'
                                }`}
                        >
                            <span className="block">🚶 Voy hacia un punto seguro</span>
                            <span
                                className={`block text-[10px] font-semibold ${opcionMePerdi === 'yendo' ? 'text-zinc-900' : 'text-zinc-400'
                                    }`}
                            >
                                Elegir destino, ver ruta y avisar al grupo
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setOpcionMePerdi('quedarse');
                                setDestinoElegidoId(null);
                                reportarPosicionYEstado('esperando_rescate', '');
                            }}
                            className={`py-3 px-3.5 rounded-2xl text-xs font-black border text-left transition-all cursor-pointer space-y-0.5 ${opcionMePerdi === 'quedarse'
                                ? 'bg-rose-500 text-white border-rose-400'
                                : 'bg-zinc-950 hover:bg-zinc-900 text-rose-300 border-rose-500/40'
                                }`}
                        >
                            <span className="block">🆘 Me quedo acá / Vengan a buscarme</span>
                            <span
                                className={`block text-[10px] font-semibold ${opcionMePerdi === 'quedarse' ? 'text-rose-100' : 'text-zinc-400'
                                    }`}
                            >
                                Enviar ubicación exacta y esperar rescate
                            </span>
                        </button>
                    </div>

                    {/* Paso 2: Solo si tocó "Voy hacia un punto seguro", muestra los puntos UNA sola vez */}
                    {opcionMePerdi === 'yendo' && (
                        <div className="space-y-2.5 pt-1">
                            {puntosConDistancia.length > 0 ? (
                                puntosConDistancia.map((punto) => {
                                    const activo = destinoElegidoId === punto.id;
                                    return (
                                        <div
                                            key={punto.id}
                                            className={`p-3 rounded-2xl border transition-all space-y-2.5 ${activo
                                                ? 'bg-emerald-950/40 border-emerald-500/60'
                                                : 'bg-zinc-950/85 border-zinc-800'
                                                }`}
                                        >
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div>
                                                    <p className="text-[10px] font-bold uppercase text-sky-400">
                                                        {punto.tipo === 'hospedaje' ? 'Hospedaje' : 'Punto seguro'}
                                                        {typeof punto.distancia === 'number'
                                                            ? ` · a ${formatearDistancia(punto.distancia)}`
                                                            : ''}
                                                    </p>
                                                    <p className="text-xs font-black text-white">
                                                        {punto.tipo === 'hospedaje' ? '🏠' : '📍'} {punto.nombre}
                                                    </p>
                                                    {punto.direccion && (
                                                        <p className="text-[11px] text-zinc-400">{punto.direccion}</p>
                                                    )}
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setDestinoElegidoId(punto.id);
                                                        reportarPosicionYEstado('volviendo_hospedaje', punto.nombre);
                                                    }}
                                                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer shrink-0 ${activo
                                                        ? 'bg-emerald-500 text-zinc-950'
                                                        : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                                                        }`}
                                                >
                                                    {activo ? '✓ Avisado al grupo' : 'Avisar que voy acá'}
                                                </button>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/80">
                                                <a
                                                    href={`https://www.google.com/maps/dir/?api=1&destination=${punto.lat},${punto.lng}&travelmode=walking`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-zinc-950 font-black text-[11px] rounded-xl no-underline"
                                                >
                                                    Caminar (Maps)
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => setTaxiCardPunto(punto)}
                                                    className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-bold text-[11px] rounded-xl flex items-center gap-1 cursor-pointer"
                                                >
                                                    <CarTaxiFront className="w-3.5 h-3.5" />
                                                    Taxi Card
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <p className="text-xs text-zinc-300 bg-zinc-950/70 border border-zinc-800 rounded-2xl p-3">
                                    Todavía no hay puntos guardados. Usá &ldquo;Me quedo acá / Vengan a buscarme&rdquo; para que el grupo vea tu pin.
                                </p>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* 2. MAPA INTERACTIVO CON LOS PINES DEL GRUPO */}
            {/* Aviso activo al grupo dentro de la app */}
            {alertasActivas.length > 0 && (
                <div className="space-y-2.5">
                    {alertasActivas.map(({ participante: p, ubi }) => {
                        const nombre = p.apodo || p.nombre || 'Viajero';
                        const esRescate = ubi.estadoAlerta === 'esperando_rescate';
                        const tieneCoords =
                            typeof ubi.lat === 'number' && typeof ubi.lng === 'number';
                        const esMio = String(p.id) === String(miId);
                        const soyRescatista =
                            Boolean(ubi.rescatistaId) &&
                            String(ubi.rescatistaId) === String(miId);

                        let textoRescate = '';
                        if (esRescate && ubi.rescatistaNombre) {
                            if (esMio) {
                                textoRescate = `🚗 ${ubi.rescatistaNombre} está yendo a buscarte`;
                            } else if (soyRescatista) {
                                textoRescate = `🚗 Vas en camino a buscar a ${nombre}`;
                            } else {
                                textoRescate = `🚗 ${ubi.rescatistaNombre} está yendo a buscar a ${nombre}`;
                            }
                        }

                        return (
                            <div
                                key={p.id}
                                className={`p-3.5 border rounded-2xl space-y-2.5 transition-all ${esRescate
                                    ? 'bg-rose-950/60 border-rose-500/60'
                                    : 'bg-amber-950/40 border-amber-500/50'
                                    }`}
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="space-y-0.5">
                                        <p
                                            className={`text-[10px] font-black uppercase tracking-wider ${esRescate ? 'text-rose-300' : 'text-amber-300'
                                                }`}
                                        >
                                            {esRescate ? 'Pedido de rescate' : 'Aviso de regreso'} ·{' '}
                                            {formatearAntiguedadSenal(ubi)}
                                        </p>
                                        <p className="text-xs font-black text-white">
                                            {esRescate ? '🆘' : '🚶'} {nombre}:{' '}
                                            {esRescate
                                                ? 'Me quedo acá, vengan a buscarme'
                                                : `Voy hacia ${ubi.destinoNombre || 'un punto seguro'}`}
                                        </p>
                                    </div>

                                    {!esMio && tieneCoords && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIntegranteSeleccionado(p.id);
                                                setCentroMapa([ubi.lat, ubi.lng]);
                                                setDisparoCentro((n) => n + 1);
                                                document
                                                    .getElementById('mapa-grupo-seguridad')
                                                    ?.scrollIntoView({
                                                        behavior: 'smooth',
                                                        block: 'center',
                                                    });
                                            }}
                                            className={`px-3 py-1.5 font-black text-[11px] rounded-xl cursor-pointer shrink-0 ${esRescate
                                                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                                                : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                                                }`}
                                        >
                                            Ver en mapa
                                        </button>
                                    )}
                                </div>

                                {/* Estado visible según el tipo de aviso */}
                                {esRescate ? (
                                    textoRescate ? (
                                        <div className="px-3 py-2 bg-emerald-500/20 border border-emerald-500/50 rounded-xl">
                                            <span className="text-xs font-black text-emerald-300">
                                                {textoRescate}
                                            </span>
                                        </div>
                                    ) : (
                                        esMio && (
                                            <div className="px-3 py-2 bg-amber-500/15 border border-amber-500/40 rounded-xl">
                                                <span className="text-xs font-bold text-amber-200">
                                                    ⏳ Alerta enviada al grupo. Esperando que un compañero confirme que va a buscarte...
                                                </span>
                                            </div>
                                        )
                                    )
                                ) : (
                                    esMio && (
                                        <div className="px-3 py-2 bg-amber-500/15 border border-amber-500/40 rounded-xl">
                                            <span className="text-xs font-bold text-amber-200">
                                                🚶 Aviso enviado al grupo: vas por tu cuenta hacia{' '}
                                                {ubi.destinoNombre || 'un punto seguro'}.
                                            </span>
                                        </div>
                                    )
                                )}

                                {/* Controles de rescate y ruta: SOLO cuando pidió que lo vayan a buscar */}
                                {!esMio && esRescate && tieneCoords && (
                                    <div className="pt-2.5 border-t border-rose-500/30 space-y-2.5">
                                        <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                                            <div>
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                                                    Punto exacto del compañero
                                                </p>
                                                <p className="text-xs font-mono font-bold text-white select-all">
                                                    {ubi.lat.toFixed(6)}, {ubi.lng.toFixed(6)}
                                                </p>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigator.clipboard?.writeText(
                                                        `${ubi.lat.toFixed(6)}, ${ubi.lng.toFixed(6)}`
                                                    );
                                                    setEstadoGPS(
                                                        `Coordenadas de ${nombre} copiadas para Uber/Cabify.`
                                                    );
                                                }}
                                                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold text-[11px] rounded-lg cursor-pointer shrink-0"
                                            >
                                                Copiar para Uber
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            {!ubi.rescatistaNombre && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleTomarRescate(p)}
                                                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-[11px] uppercase tracking-wider rounded-xl cursor-pointer"
                                                >
                                                    Voy a buscarlo
                                                </button>
                                            )}

                                            <a
                                                href={`https://www.google.com/maps/dir/?api=1&destination=${ubi.lat},${ubi.lng}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-3 py-1.5 bg-zinc-100 hover:bg-white text-zinc-950 font-black text-[11px] uppercase tracking-wider rounded-xl no-underline"
                                            >
                                                Cómo llegar
                                            </a>

                                            {soyRescatista && (
                                                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rose-500/20">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCerrarRescateEncontrado(p)}
                                                        className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-[11px] uppercase tracking-wider rounded-xl cursor-pointer"
                                                    >
                                                        ✅ Ya lo encontré
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleCancelarRescate(p)}
                                                        className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-bold text-[11px] uppercase tracking-wider rounded-xl cursor-pointer"
                                                    >
                                                        Cancelar rescate
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
            <div

                id="mapa-grupo-seguridad"
                className="w-full rounded-2xl overflow-hidden border border-zinc-800 relative z-0"
                style={{ height: '350px' }}
            >
                <MapContainer
                    center={centroMapa}
                    zoom={13}
                    scrollWheelZoom={false}
                    style={{ height: '100%', width: '100%' }}
                >
                    <TileLayer
                        attribution="&copy; OpenStreetMap contributors"
                        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <ControlMapa
                        target={centroMapa}
                        disparoCentro={disparoCentro}
                        boundsGrupo={coordsActivas}
                        disparoBounds={disparoBounds}
                    />
                    {enModoAlerta &&
                        miUbicacion &&
                        typeof miUbicacion.lat === 'number' &&
                        puntoMasCercano && (
                            <Polyline
                                positions={[
                                    [miUbicacion.lat, miUbicacion.lng],
                                    [puntoMasCercano.lat, puntoMasCercano.lng],
                                ]}
                                pathOptions={{
                                    color: '#f43f5e',
                                    weight: 4,
                                    dashArray: '8, 8',
                                }}
                            />
                        )}

                    {participantes.map((p) => {
                        const ubi = ubicaciones[p.id];
                        if (!ubi) return null;

                        const posVisual = obtenerPosicionVisualMarcador(
                            ubi.lat,
                            ubi.lng,
                            `user_${p.id}`,
                            todosLosMarcadores
                        );
                        if (!posVisual) return null;

                        return (
                            <Marker
                                key={p.id}
                                position={posVisual}
                                icon={crearPinAvatar(p, integranteSeleccionado === p.id)}
                                zIndexOffset={integranteSeleccionado === p.id ? 1000 : 0}
                            >
                                <Popup>
                                    <div className="text-zinc-900 text-xs font-sans space-y-0.5">
                                        <p className="font-black">{p.apodo || p.nombre || 'Viajero'}</p>
                                        <p className="text-[11px] text-zinc-600">
                                            Última señal: {ubi.hora}
                                            {ubi.precision ? ` · ±${ubi.precision}m` : ''}
                                        </p>
                                        {ubi.estadoAlerta === 'esperando_rescate' && (
                                            <p className="text-[11px] font-bold text-rose-600">
                                                🆘 Pide que lo pasen a buscar acá
                                            </p>
                                        )}
                                        {ubi.estadoAlerta === 'volviendo_hospedaje' && (
                                            <p className="text-[11px] font-bold text-amber-600">
                                                🚶 Volviendo{ubi.destinoNombre ? ` a ${ubi.destinoNombre}` : ''}
                                            </p>
                                        )}
                                    </div>
                                </Popup>
                            </Marker>
                        );
                    })}

                    {puntosBase.map((punto) => {
                        const posVisualPunto = obtenerPosicionVisualMarcador(
                            punto?.lat,
                            punto?.lng,
                            `punto_${punto?.id}`,
                            todosLosMarcadores
                        );
                        if (!posVisualPunto) return null;

                        const urlComoLlegar = `https://www.google.com/maps/dir/?api=1&destination=${punto.lat},${punto.lng}`;

                        return (
                            <Marker
                                key={punto.id}
                                position={posVisualPunto}
                                icon={crearPinPuntoBase(punto)}
                            >
                                <Popup>
                                    <div className="text-zinc-900 text-xs font-sans space-y-1.5 min-w-[150px]">
                                        <p className="font-black">{punto.nombre}</p>
                                        <p className="text-[11px] text-zinc-600">
                                            Cargado por {punto.creadoPor || 'Viajero'} · {punto.hora || ''}
                                        </p>
                                        <a
                                            href={urlComoLlegar}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-block mt-1 px-2.5 py-1 bg-sky-600 text-white font-bold text-[11px] rounded-lg no-underline"
                                        >
                                            Cómo llegar en Maps
                                        </a>
                                    </div>
                                </Popup>
                            </Marker>
                        );
                    })}
                </MapContainer>
            </div>
            <p className="text-[10px] text-zinc-500 text-center">
                Tocá un integrante arriba para centrar su última ubicación o usá &ldquo;Ver grupo&rdquo;.
            </p>

            {/* HOSPEDAJE Y PUNTOS DE ENCUENTRO */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                    <h3 className="text-xs font-extrabold text-sky-400 uppercase tracking-widest">
                        Hospedaje y Puntos de Encuentro
                    </h3>
                    <span className="text-[10px] text-zinc-400">
                        Funciona offline si guardaste el mapa
                    </span>
                </div>

                <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                        <select
                            value={tipoPunto}
                            onChange={(e) => setTipoPunto(e.target.value)}
                            className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 text-zinc-200 text-xs font-bold rounded-xl px-3 py-2.5"
                        >
                            <option value="hospedaje">🏠 Hospedaje</option>
                            <option value="encuentro">📍 Punto de encuentro</option>
                        </select>

                        <button
                            type="button"
                            onClick={handleGuardarPuntoActual}
                            disabled={guardandoPunto}
                            className="px-4 py-2.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-zinc-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer shrink-0"
                        >
                            {guardandoPunto ? 'Guardando...' : 'Guardar ubicacion'}
                        </button>
                    </div>

                    <input
                        type="text"
                        value={nombrePunto}
                        onChange={(e) => setNombrePunto(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleGuardarPuntoActual();
                            }
                        }}
                        enterKeyHint="done"
                        placeholder="Nombre del lugar (ej: Depto centro, Recital)..."
                        className="w-full min-w-0 bg-zinc-950 border border-zinc-800 text-white placeholder:text-zinc-500 text-xs rounded-xl px-3 py-2.5"
                    />
                    <input
                        type="text"
                        value={direccionPunto}
                        onChange={(e) => setDireccionPunto(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleGuardarPuntoActual();
                            }
                        }}
                        enterKeyHint="done"
                        placeholder="Dirección para Taxi Card (opcional; se autocompleta con red)..."
                        className="w-full min-w-0 bg-zinc-950 border border-zinc-800 text-white placeholder:text-zinc-500 text-xs rounded-xl px-3 py-2.5"
                    />
                </div>
                {puntosBase.length > 0 && (
                    <div className="space-y-2">
                        {puntosBase.map((punto) => {
                            const urlMaps = `https://www.google.com/maps/dir/?api=1&destination=${punto.lat},${punto.lng}`;
                            return (
                                <div
                                    key={punto.id}
                                    className="p-3 bg-zinc-950/70 border border-zinc-800/80 rounded-2xl flex flex-wrap items-center justify-between gap-2"
                                >
                                    <div>
                                        <p className="text-xs font-bold text-white">
                                            {punto.tipo === 'hospedaje' ? '🏠' : '📍'} {punto.nombre}
                                        </p>
                                        {punto.direccion && (
                                            <p className="text-[11px] text-zinc-300">{punto.direccion}</p>
                                        )}
                                        <p className="text-[10px] text-zinc-400">
                                            Por {punto.creadoPor || 'Viajero'} · {punto.hora || ''}
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (typeof punto.lat !== 'number' || typeof punto.lng !== 'number') return;
                                                setCentroMapa([punto.lat, punto.lng]);
                                                setDisparoCentro((n) => n + 1);
                                                document.getElementById('mapa-grupo-seguridad')?.scrollIntoView({
                                                    behavior: 'smooth',
                                                    block: 'center',
                                                });
                                            }}
                                            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold rounded-xl cursor-pointer"
                                        >
                                            Ver en mapa
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setTaxiCardPunto(punto)}
                                            className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold rounded-xl cursor-pointer"
                                        >
                                            Taxi Card
                                        </button>
                                        <a
                                            href={urlMaps}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[11px] font-bold rounded-xl no-underline"
                                        >
                                            Cómo llegar
                                        </a>
                                        <button
                                            type="button"
                                            onClick={() => handleEliminarPunto(punto.id)}
                                            onBlur={() => {
                                                if (confirmarBorrarPuntoId === punto.id) {
                                                    setConfirmarBorrarPuntoId(null);
                                                }
                                            }}
                                            className={`px-3 py-1.5 text-[11px] font-bold rounded-xl border transition-all cursor-pointer ${confirmarBorrarPuntoId === punto.id
                                                ? 'bg-rose-500/25 border-rose-500/60 text-rose-200'
                                                : 'bg-zinc-900 hover:bg-rose-500/10 border-zinc-800 hover:border-rose-500/30 text-zinc-400 hover:text-rose-300'
                                                }`}
                                        >
                                            {confirmarBorrarPuntoId === punto.id ? 'Confirmar' : 'Borrar'}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
                {/* MODAL TAXI CARD */}
                {taxiCardPunto && (
                    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4">
                        <div className="w-full max-w-md bg-zinc-950 border-2 border-amber-400 rounded-3xl p-6 space-y-5 shadow-2xl">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                                    <CarTaxiFront className="w-4 h-4" />
                                    Taxi Card / Destino
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setTaxiCardPunto(null)}
                                    className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                                    aria-label="Cerrar Taxi Card"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="bg-white text-zinc-950 rounded-2xl p-5 space-y-3">
                                <p className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                                    Por favor, lléveme a:
                                </p>
                                <p className="text-2xl font-black leading-tight">
                                    {taxiCardPunto.nombre}
                                </p>
                                {taxiCardPunto.direccion ? (
                                    <p className="text-lg font-bold text-zinc-800 leading-snug">
                                        {taxiCardPunto.direccion}
                                    </p>
                                ) : (
                                    <p className="text-xs font-semibold text-zinc-500">
                                        Sin dirección escrita cargada
                                    </p>
                                )}
                                <p className="text-xs font-mono text-zinc-600 pt-2 border-t border-zinc-200">
                                    {typeof taxiCardPunto.lat === 'number' && typeof taxiCardPunto.lng === 'number'
                                        ? `GPS: ${taxiCardPunto.lat.toFixed(5)}, ${taxiCardPunto.lng.toFixed(5)}`
                                        : 'GPS no disponible'}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setTaxiCardPunto(null)}
                                className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider rounded-xl cursor-pointer"
                            >
                                Cerrar tarjeta
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* 3. CONTACTOS DE EMERGENCIA Y CREDENCIAL */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-800/80">
                    <div className="flex items-center gap-2">
                        <PhoneCall className="w-4 h-4 text-amber-400" />
                        <h3 className="text-xs font-extrabold text-amber-400 uppercase tracking-widest">
                            Contactos de Emergencia y Asistencia
                        </h3>
                    </div>
                    <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-full font-extrabold shrink-0 ${tieneSeguroCargado
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                            }`}
                    >
                        {tieneSeguroCargado ? 'Respaldo activo' : 'Sin cargar'}
                    </span>
                </div>

                {/* FILAS DE ACCIÓN DIRECTA (SEPARADAS E IDENTIFICADAS) */}
                <div className="space-y-2.5">
                    {/* Fila 1: Asistencia Médica */}
                    <div className="p-3.5 bg-zinc-950/70 border border-amber-500/25 rounded-2xl space-y-3">
                        <div className="space-y-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                                    Asistencia Médica
                                </span>
                                {!telefono24hs && !whatsapp && (
                                    <span className="text-[10px] text-zinc-500 font-semibold">
                                        Sin número
                                    </span>
                                )}
                            </div>

                            <p className="text-base font-black text-white uppercase tracking-wide truncate">
                                {aseguradora || 'Sin aseguradora cargada'}
                            </p>

                            {telefono24hs || whatsapp ? (
                                <div className="text-xs font-bold text-zinc-300 pt-0.5 space-y-0.5">
                                    {telefono24hs && (
                                        <p className="break-words">
                                            <span className="text-amber-400/90 font-semibold">Tel 24hs:</span>{' '}
                                            {extraerPrimerNumero(telefono24hs)}
                                        </p>
                                    )}
                                    {whatsapp && (
                                        <p className="break-words">
                                            <span className="text-emerald-400/90 font-semibold">WhatsApp:</span>{' '}
                                            {extraerPrimerNumero(whatsapp)}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <p className="text-xs font-black text-zinc-400 pt-0.5">
                                    Cargalo en Configuración
                                </p>
                            )}
                        </div>

                        {(telefono24hs || whatsapp) && (
                            <div className="flex items-center gap-2 pt-0.5">
                                {telefono24hs && (
                                    <a
                                        href={`tel:${limpiarTelefono(telefono24hs)}`}
                                        className="flex-1 py-2.5 px-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-black rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/15"
                                    >
                                        <PhoneCall className="w-3.5 h-3.5 stroke-[2.5]" /> Llamar
                                    </a>
                                )}
                                {whatsapp && (
                                    <a
                                        href={`https://wa.me/${limpiarWhatsapp(whatsapp)}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex-1 py-2.5 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5"
                                    >
                                        WhatsApp
                                    </a>
                                )}
                            </div>
                        )}
                    </div>
                    {/* CREDENCIAL DE PÓLIZA Y DOCUMENTACIÓN */}
                    <div className="bg-gradient-to-br from-zinc-950 via-zinc-900/90 to-zinc-950 border border-amber-500/30 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-xs sm:text-[13px] font-black text-amber-300/90 uppercase tracking-wider">
                                    {aseguradora ? `Póliza · ${aseguradora}` : 'Nro. de Póliza / Contrato'}
                                </p>
                                <div className="flex items-center gap-2 mt-1">
                                    <p className="text-sm sm:text-base font-black text-white tracking-wider truncate">
                                        {numeroPoliza || 'No cargada'}
                                    </p>
                                    {numeroPoliza && (
                                        <button
                                            type="button"
                                            onClick={() => handleCopiarPoliza(numeroPoliza)}
                                            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
                                            title="Copiar número de póliza"
                                            aria-label="Copiar número de póliza"
                                        >
                                            {copiadoPoliza ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                            )}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>


                        <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-800/80">
                            <button
                                type="button"
                                disabled={!comprobanteUrl}
                                onClick={() => {
                                    if (!comprobanteUrl) return;
                                    setFotoModalTitulo('Comprobante del Seguro');
                                    setFotoModalUrl(comprobanteUrl);
                                }}
                                className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl font-bold text-xs transition-all border ${comprobanteUrl
                                    ? 'bg-zinc-900 hover:bg-zinc-800 border-amber-500/30 text-amber-300 cursor-pointer'
                                    : 'bg-zinc-950/50 border-zinc-800/70 text-zinc-600 cursor-not-allowed'
                                    }`}
                            >
                                {comprobanteUrl ? 'Ver Comprobante' : 'Sin Comprobante'}
                            </button>

                            <button
                                type="button"
                                disabled={!documentoUrl}
                                onClick={() => {
                                    if (!documentoUrl) return;
                                    setFotoModalTitulo('Foto Pasaporte / DNI');
                                    setFotoModalUrl(documentoUrl);
                                }}
                                className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl font-bold text-xs transition-all border ${documentoUrl
                                    ? 'bg-zinc-900 hover:bg-zinc-800 border-emerald-500/30 text-emerald-300 cursor-pointer'
                                    : 'bg-zinc-950/50 border-zinc-800/70 text-zinc-600 cursor-not-allowed'
                                    }`}
                            >
                                {documentoUrl ? 'Ver Pasaporte / DNI' : 'Sin Pasaporte / DNI'}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Fila 2: Contacto Familiar de Emergencia */}
                <div className="p-3.5 bg-red-950/20 border border-red-500/30 rounded-2xl flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                        <span className="block text-xs sm:text-[13px] font-black text-red-400 uppercase tracking-wider">
                            Contacto Familiar de Emergencia
                        </span>
                        <p className="text-sm sm:text-base font-black text-white truncate">
                            {contactoNombre || 'Sin contacto de emergencia'}
                        </p>
                        <p className="text-xs sm:text-sm font-bold text-red-200 truncate">
                            {contactoTelefono || 'Cargalo en Configuración'}
                        </p>
                    </div>
                    {contactoTelefono ? (
                        <a
                            href={`tel:${limpiarTelefono(contactoTelefono)}`}
                            className="px-3.5 py-2 bg-red-500 hover:bg-red-400 text-white text-xs font-black rounded-xl transition-all flex items-center gap-1.5 shrink-0 shadow-md shadow-red-500/20"
                        >
                            <PhoneCall className="w-3.5 h-3.5 stroke-[2.5]" /> Llamar
                        </a>
                    ) : (
                        <span className="text-[10px] text-zinc-500 font-semibold shrink-0">
                            Sin número
                        </span>
                    )}
                </div>
            </div>



            {/* Visor rápido para comprobante o pasaporte/DNI */}
            {
                fotoModalUrl && (() => {
                    const tipoActual =
                        fotoModalTitulo === 'Comprobante del Seguro'
                            ? 'comprobante'
                            : fotoModalTitulo === 'Foto Pasaporte / DNI'
                                ? 'documento'
                                : null;
                    const respaldoLocal = tipoActual ? obtenerRespaldoLocal(tipoActual) : '';
                    const srcInicial =
                        !navigator.onLine && respaldoLocal ? respaldoLocal : fotoModalUrl;

                    return (
                        <div
                            onClick={() => setFotoModalUrl(null)}
                            className="fixed inset-0 z-[99999] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
                        >
                            <div
                                onClick={(e) => e.stopPropagation()}
                                className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-4 space-y-3 shadow-2xl"
                            >
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-black text-white uppercase tracking-wider">
                                        {fotoModalTitulo}
                                    </h4>
                                    <button
                                        type="button"
                                        onClick={() => setFotoModalUrl(null)}
                                        className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl cursor-pointer"
                                    >
                                        Cerrar
                                    </button>
                                </div>
                                <img
                                    key={fotoModalUrl}
                                    src={srcInicial}
                                    alt={fotoModalTitulo}
                                    onError={(e) => {
                                        if (respaldoLocal && e.currentTarget.src !== respaldoLocal) {
                                            e.currentTarget.src = respaldoLocal;
                                        }
                                    }}
                                    className="w-full max-h-[70vh] object-contain rounded-2xl bg-zinc-950"
                                />
                            </div>
                        </div>
                    );
                })()
            }
        </div >
    );
};

export default SeguridadYMapaSection;


