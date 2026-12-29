import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, setDoc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

const ViajeContext = createContext();


const PORTADA_DEFAULT = 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=600&auto=format&fit=crop';
const STORAGE_PUNTOS_KEY = 'viaje_puntos_base';
const MAX_HISTORIAL_ELIMINADOS = 10;

const ASISTENCIA_DEFAULT = {
    aseguradora: '',
    numeroPoliza: '',
    telefono24hs: '',
    whatsapp: '',
    contactoEmergenciaNombre: '',
    contactoEmergenciaTelefono: '',
    comprobanteUrl: '',
    documentoUrl: ''
};

const normalizarUsuario = (raw = {}, fallbackId = Date.now()) => ({
    id: raw.id || fallbackId,
    nombre: (raw.nombre || '').trim(),
    apellido: (raw.apellido || '').trim(),
    apodo: (raw.apodo || '').trim(),
    alias: (raw.alias || '').trim(),
    descripcion: (raw.descripcion || '').trim(),
    fotoPerfil: raw.fotoPerfil || '',
    asistencia: {
        ...ASISTENCIA_DEFAULT,
        ...(raw.asistencia || {})
    }
});

const normalizarAsistencia = (rawAsistencia = {}) => {
    const limpia = Object.fromEntries(
        Object.entries(rawAsistencia || {}).filter(([, valor]) => valor !== undefined)
    );
    return {
        ...ASISTENCIA_DEFAULT,
        ...limpia
    };
};
const obtenerViajeIdInicial = () => {
    try {
        const params = new URLSearchParams(window.location.search);
        const desdeUrl = params.get('viaje')?.trim();
        if (desdeUrl) {
            localStorage.setItem('viaje_activo_id', desdeUrl);
            return desdeUrl;
        }
        return localStorage.getItem('viaje_activo_id') || '';
    } catch {
        return '';
    }
};

const normalizarParticipante = (raw = {}) => ({
    ...raw,
    id: raw.id || `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    nombre: (raw.nombre || '').trim(),
    apellido: (raw.apellido || '').trim(),
    apodo: (raw.apodo || '').trim(),
    alias: (raw.alias || '').trim(),
    descripcion: (raw.descripcion || '').trim(),
    fotoPerfil: raw.fotoPerfil || '',
    asistencia: normalizarAsistencia(raw.asistencia)
});

const normalizarCotizacion = (valor, destino, origen) => {
    if ((destino || 'ARS') === (origen || 'USD')) return 1;
    const num = Number(valor);
    return Number.isFinite(num) && num > 0 ? num : 1;
};

const obtenerDeviceId = () => {
    const clave = 'viajando_device_id';
    try {
        let id = localStorage.getItem(clave);
        if (!id) {
            id = typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            localStorage.setItem(clave, id);
        }
        return id;
    } catch {
        return `dev_fallback_${Date.now()}`;
    }
};

const STORAGE_IDIOMA = 'viajando_idioma';

const obtenerIdiomaInicial = () => {
    try {
        const guardado = localStorage.getItem(STORAGE_IDIOMA);
        if (guardado === 'es' || guardado === 'en') return guardado;
        if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')) {
            return 'en';
        }
        return 'es';
    } catch {
        return 'es';
    }
};


const STORAGE_GRUPOS_RECIENTES = 'viajando_grupos_recientes';
const GUMROAD_PRODUCT_ID = import.meta.env.VITE_GUMROAD_PRODUCT_ID || 'TU_PRODUCT_ID_DE_GUMROAD';
const MAX_DISPOSITIVOS_GUMROAD = 3;

const leerGruposRecientes = () => {
    try {
        const raw = localStorage.getItem(STORAGE_GRUPOS_RECIENTES);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const guardarGrupoReciente = (id, nombre) => {
    if (!id) return;
    const actuales = leerGruposRecientes().filter((g) => g.id !== id);
    const actualizado = [
        { id, nombre: nombre || `Grupo ${id.slice(0, 6)}`, ultimaConexion: Date.now() },
        ...actuales
    ].slice(0, 5); // Guarda los últimos 5 grupos
    localStorage.setItem(STORAGE_GRUPOS_RECIENTES, JSON.stringify(actualizado));
    return actualizado;
};

export const ViajeProvider = ({ children }) => {
    const [viajeId, setViajeId] = useState(() => obtenerViajeIdInicial());
    const modoSolo = !viajeId;
    const viajeDocRef = viajeId ? doc(db, 'viajes', viajeId) : null;
    const [usuarioLocal, setUsuarioLocal] = useState(() => {
        try {
            const saved = localStorage.getItem('viaje_usuario_local');
            const parsed = saved ? JSON.parse(saved) : {};
            return normalizarUsuario(parsed, Date.now());
        } catch {
            return normalizarUsuario({}, Date.now());
        }
    });
    const [puntosBase, setPuntosBase] = useState(() => {
        try {
            const saved = localStorage.getItem(STORAGE_PUNTOS_KEY);
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });
    const [licenciaActiva, setLicenciaActiva] = useState(() => {
        try {
            const saved = localStorage.getItem('viaje_licencia_activa');
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });

    const [idioma, setIdioma] = useState(() => obtenerIdiomaInicial());

    const cambiarIdioma = (nuevoIdioma) => {
        const validado = nuevoIdioma === 'en' ? 'en' : 'es';
        setIdioma(validado);
        try {
            localStorage.setItem(STORAGE_IDIOMA, validado);
        } catch { }
    };


    const [gruposRecientes, setGruposRecientes] = useState(() => leerGruposRecientes());
    const [nombreViaje, setNombreViaje] = useState(() => {
        try {
            if (obtenerViajeIdInicial()) return '';
            return localStorage.getItem('viaje_solo_nombre') || 'Viaje personal';
        } catch {
            return 'Viaje personal';
        }
    });

    const [portadaViaje, setPortadaViaje] = useState(() => {
        try {
            if (obtenerViajeIdInicial()) return PORTADA_DEFAULT;
            return localStorage.getItem('viaje_solo_portada') || PORTADA_DEFAULT;
        } catch {
            return PORTADA_DEFAULT;
        }
    });
    const [monedaDestino, setMonedaDestino] = useState('ARS');
    const [monedaOrigen, setMonedaOrigen] = useState('USD');
    const [cotizacion, setCotizacion] = useState(1);
    const [gastosEliminados, setGastosEliminados] = useState([]);
    const [participantesList, setParticipantesList] = useState(() => {
        try {
            if (obtenerViajeIdInicial()) return [];
            const saved = localStorage.getItem('viaje_solo_participantes');
            const parsed = saved ? JSON.parse(saved) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    });
    const [isConfigOpen, setIsConfigOpen] = useState(false);
    const [ubicacionesMap, setUbicacionesMap] = useState({});


    const [gastosList, setGastosList] = useState(() => {
        if (obtenerViajeIdInicial()) return [];
        try {
            const saved = localStorage.getItem('viaje_solo_gastos');
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });

    useEffect(() => {
        if (!modoSolo) return;
        const payload = JSON.stringify(gastosList);
        try {
            localStorage.setItem('viaje_solo_gastos', payload);
        } catch {
            try {
                const sinFotos = gastosList.map(({ foto, comprobante, ...resto }) => resto);
                localStorage.setItem('viaje_solo_gastos', JSON.stringify(sinFotos));
            } catch { }
        }
    }, [gastosList, modoSolo]);

    useEffect(() => {
        if (!modoSolo) return;
        try {
            localStorage.setItem('viaje_solo_participantes', JSON.stringify(participantesList));
        } catch { }
    }, [participantesList, modoSolo]);

    useEffect(() => {
        if (!modoSolo) return;
        try {
            localStorage.setItem('viaje_solo_portada', portadaViaje || '');
        } catch { }
    }, [portadaViaje, modoSolo]);

    useEffect(() => {
        if (!modoSolo) return;
        try {
            localStorage.setItem('viaje_solo_nombre', nombreViaje || '');
        } catch { }
    }, [nombreViaje, modoSolo]);

    const construirLinkViaje = (id) => {
        if (!id) return '';
        const baseUrl = (import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/$/, '');
        return `${baseUrl}/?viaje=${encodeURIComponent(id)}`;
    };

    const crearViajeGrupal = async (nombreNuevoViaje = 'Viaje Grupal') => {
        if (!licenciaActiva?.codigo) {
            return {
                ok: false,
                requiereLicencia: true,
                mensaje: 'Necesitás activar tu código de licencia para crear un viaje grupal.'
            };
        }

        const nombreLimpio = (typeof nombreNuevoViaje === 'string' && nombreNuevoViaje.trim())
            ? nombreNuevoViaje.trim()
            : 'Viaje Grupal';

        const slugBase = nombreLimpio
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 20) || 'viaje';

        const nuevoId = `${slugBase}-${Date.now().toString(36)}`;
        const nuevoRef = doc(db, 'viajes', nuevoId);

        const tienePerfil = Boolean(usuarioLocal?.nombre && usuarioLocal.nombre.trim() !== '');
        const participantesIniciales = tienePerfil
            ? [normalizarParticipante(usuarioLocal)]
            : [];

        const payloadInicial = {
            nombreViaje: nombreLimpio,
            portadaViaje: portadaViaje || PORTADA_DEFAULT,
            monedaDestino: monedaDestino || 'ARS',
            monedaOrigen: monedaOrigen || 'USD',
            cotizacion: normalizarCotizacion(cotizacion, monedaDestino, monedaOrigen),
            gastos: [],
            gastosEliminados: [],
            participantes: participantesIniciales,
            ubicaciones: {},
            puntosBase: [],
            creadoPorDeviceId: obtenerDeviceId(),
            licenciaCodigo: licenciaActiva.codigo,
            creadoEn: new Date().toISOString()
        };

        try {
            await setDoc(nuevoRef, payloadInicial);
            localStorage.setItem('viaje_activo_id', nuevoId);

            const listaActualizada = guardarGrupoReciente(nuevoId, nombreLimpio);
            if (listaActualizada) setGruposRecientes(listaActualizada);

            setViajeId(nuevoId);
            setNombreViaje(nombreLimpio);
            setGastosList([]);
            setGastosEliminados([]);
            setParticipantesList(participantesIniciales);
            setUbicacionesMap({});
            setPuntosBase([]);

            const url = new URL(window.location.href);
            url.searchParams.set('viaje', nuevoId);
            window.history.replaceState({}, '', url.toString());

            return {
                ok: true,
                viajeId: nuevoId,
                linkInvitacion: construirLinkViaje(nuevoId)
            };
        } catch (error) {
            console.error('Error al crear viaje grupal:', error);
            return {
                ok: false,
                mensaje: 'No se pudo crear el viaje grupal. Revisá la conexión.'
            };
        }
    };


    const conectarAViajeGrupal = (targetId) => {
        const idLimpio = (targetId || '').trim();
        if (!idLimpio) return;

        if (!viajeId) {
            respaldarViajePersonal();
        }

        localStorage.setItem('viaje_activo_id', idLimpio);
        const url = new URL(window.location.href);
        url.searchParams.set('viaje', idLimpio);
        window.history.replaceState({}, '', url.toString());

        setViajeId(idLimpio);
    };

    const quitarGrupoReciente = (targetId) => {
        const idLimpio = (targetId || '').trim();
        if (!idLimpio) return;

        try {
            const actuales = Array.isArray(gruposRecientes) ? gruposRecientes : [];
            const filtrados = actuales.filter((g) => g?.id !== idLimpio);

            // Si tenés una constante propia para la clave de recientes, reemplazá este bloque por tu setItem
            const raw = localStorage.getItem('viajando_grupos_recientes');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    localStorage.setItem(
                        'viajando_grupos_recientes',
                        JSON.stringify(parsed.filter((g) => g?.id !== idLimpio))
                    );
                }
            }

            setGruposRecientes(filtrados);
        } catch {
            setGruposRecientes((prev) => (Array.isArray(prev) ? prev.filter((g) => g?.id !== idLimpio) : []));
        }
    };

    const CLAVE_VIAJE_PERSONAL_CACHE = 'viajando_viaje_personal_cache';

    // Llamá esto antes de conectar a Firestore en conectarAViajeGrupal (cuando !viajeId)
    const respaldarViajePersonal = () => {
        try {
            const snapshot = {
                nombreViaje: viajeState?.nombreViaje || 'Mi Viaje',
                portadaViaje: viajeState?.portadaViaje || '',
                monedaDestino: viajeState?.monedaDestino || 'ARS',
                monedaOrigen: viajeState?.monedaOrigen || 'USD',
                cotizacion: viajeState?.cotizacion ?? 1,
                usuario: viajeState?.usuario || null
            };
            localStorage.setItem(CLAVE_VIAJE_PERSONAL_CACHE, JSON.stringify(snapshot));
        } catch { }
    };

    const rehidratarModoPersonal = () => {
        try {
            const nombreGuardado = localStorage.getItem('viaje_solo_nombre');
            const portadaGuardada = localStorage.getItem('viaje_solo_portada');
            const gastosRaw = localStorage.getItem('viaje_solo_gastos');
            const participantesRaw = localStorage.getItem('viaje_solo_participantes');

            if (nombreGuardado !== null) {
                setNombreViaje(nombreGuardado || 'Mi Viaje');
            }
            if (portadaGuardada !== null) {
                setPortadaViaje(portadaGuardada || '');
            }
            if (gastosRaw) {
                const parsedGastos = JSON.parse(gastosRaw);
                if (Array.isArray(parsedGastos)) setGastosList(parsedGastos);
            }
            if (participantesRaw) {
                const parsedParticipantes = JSON.parse(participantesRaw);
                if (Array.isArray(parsedParticipantes)) setParticipantesList(parsedParticipantes);
            }
        } catch { }
    };

    const salirDelViajeGrupal = () => {
        try {
            localStorage.removeItem('viaje_activo_id');
            const url = new URL(window.location.href);
            url.searchParams.delete('viaje');
            window.history.replaceState({}, '', url.toString());
        } catch { }

        setViajeId('');
        setGastosEliminados([]);
        setUbicacionesMap({});
        rehidratarModoPersonal();
    };

        const activarLicencia = async (codigoIngresado) => {
            const codigo = (codigoIngresado || '').trim().toUpperCase();
            if (!codigo) {
                return { ok: false, mensaje: 'Ingresá un código de licencia.' };
            }

            const deviceId = obtenerDeviceId(); // Tu helper actual de viajando_device_id

            try {
                // 1) Intentar primero en Firestore (licencias emitidas para Argentina / manuales)
                const licRef = doc(db, 'licencias', codigo);
                const licSnap = await getDoc(licRef);

                if (licSnap.exists()) {
                    const licData = licSnap.data();

                    if (licData.activa === false) {
                        return { ok: false, mensaje: 'Esta licencia fue desactivada.' };
                    }

                    const maxDisp = Number(licData.maxDispositivos) || 3;
                    const dispositivos = Array.isArray(licData.dispositivos) ? licData.dispositivos : [];

                    if (!dispositivos.includes(deviceId) && dispositivos.length >= maxDisp) {
                        return {
                            ok: false,
                            mensaje: `Límite de ${maxDisp} dispositivos alcanzado para esta licencia.`
                        };
                    }

                    if (!dispositivos.includes(deviceId)) {
                        await updateDoc(licRef, {
                            dispositivos: [...dispositivos, deviceId],
                            ultimaActivacion: serverTimestamp()
                        });
                    }

                    const payloadLicencia = {
                        codigo,
                        origen: 'firestore',
                        activadaEn: Date.now()
                    };

                    localStorage.setItem('viaje_licencia_activa', JSON.stringify(payloadLicencia));
                    setLicenciaActiva(payloadLicencia);
                    return { ok: true, mensaje: 'Licencia activada correctamente.' };
                }

                // 2) Si no está en Firestore, validar contra Gumroad API (ventas internacionales USD)
                const resp = await fetch('https://api.gumroad.com/v2/licenses/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({
                        product_id: GUMROAD_PRODUCT_ID,
                        license_key: codigo,
                        increment_uses_count: 'true'
                    })
                });

                const gumroadData = await resp.json();

                if (gumroadData?.success) {
                    const purchase = gumroadData.purchase || {};

                    if (purchase.refunded || purchase.chargebacked) {
                        return { ok: false, mensaje: 'Esta licencia fue reembolsada o cancelada.' };
                    }

                    if (Number(gumroadData.uses || 1) > MAX_DISPOSITIVOS_GUMROAD) {
                        return {
                            ok: false,
                            mensaje: `Esta licencia ya alcanzó el máximo de ${MAX_DISPOSITIVOS_GUMROAD} activaciones.`
                        };
                    }

                    const payloadLicencia = {
                        codigo,
                        origen: 'gumroad',
                        email: purchase.email || null,
                        activadaEn: Date.now()
                    };

                    localStorage.setItem('viaje_licencia_activa', JSON.stringify(payloadLicencia));
                    setLicenciaActiva(payloadLicencia);
                    return { ok: true, mensaje: 'Licencia internacional activada correctamente.' };
                }

                return { ok: false, mensaje: 'Código de licencia inválido o inexistente.' };
            } catch (error) {
                console.error('Error al validar licencia:', error);
                return {
                    ok: false,
                    mensaje: 'No se pudo verificar la licencia. Revisá tu conexión e intentá de nuevo.'
                };
            }
        };

        const viajeIdRef = useRef(viajeId);
        const suscripcionSeqRef = useRef(0);

        useEffect(() => {
            viajeIdRef.current = viajeId;
        }, [viajeId]);

        useEffect(() => {
            const idEsperado = (viajeId || '').trim();
            if (!idEsperado || !viajeDocRef) {
                return;
            }

            const seq = ++suscripcionSeqRef.current;

            const unsubscribe = onSnapshot(
                viajeDocRef,
                (docSnap) => {
                    // Descarta eventos tardíos si ya saliste a Modo Personal o cambiaste de grupo
                    if (seq !== suscripcionSeqRef.current || viajeIdRef.current !== idEsperado) {
                        return;
                    }

                    if (docSnap.exists()) {
                        const data = docSnap.data();
                        if (data.nombreViaje !== undefined) setNombreViaje(data.nombreViaje);
                        if (data.portadaViaje !== undefined) setPortadaViaje(data.portadaViaje);

                        const listaActualizada = guardarGrupoReciente(idEsperado, data?.nombreViaje);
                        if (listaActualizada) setGruposRecientes(listaActualizada);

                        const destinoDoc = data.monedaDestino || 'ARS';
                        const origenDoc = data.monedaOrigen || 'USD';
                        setMonedaDestino(destinoDoc);
                        setMonedaOrigen(origenDoc);
                        if (data.cotizacion !== undefined) {
                            setCotizacion(normalizarCotizacion(data.cotizacion, destinoDoc, origenDoc));
                        }

                        setGastosList(Array.isArray(data.gastos) ? data.gastos : []);
                        setGastosEliminados(Array.isArray(data.gastosEliminados) ? data.gastosEliminados : []);
                        setParticipantesList(
                            Array.isArray(data.participantes)
                                ? data.participantes.map(normalizarParticipante)
                                : []
                        );
                        setUbicacionesMap(
                            data.ubicaciones && typeof data.ubicaciones === 'object' ? data.ubicaciones : {}
                        );

                        const puntosDoc = Array.isArray(data.puntosBase) ? data.puntosBase : [];
                        setPuntosBase(puntosDoc);
                        try {
                            localStorage.setItem(STORAGE_PUNTOS_KEY, JSON.stringify(puntosDoc));
                        } catch { }
                    }
                },
                (error) => {
                    if (seq !== suscripcionSeqRef.current) return;
                    console.error('Error sincronizando con Firebase:', error);
                }
            );

            return () => {
                suscripcionSeqRef.current += 1;
                unsubscribe();
            };
        }, [viajeId, viajeDocRef]);

        const viajeState = useMemo(() => ({
            nombreViaje,
            portadaViaje,
            monedaDestino,
            monedaOrigen,
            cotizacion,
            usuario: usuarioLocal,
            ubicaciones: ubicacionesMap
        }), [
            nombreViaje,
            portadaViaje,
            monedaDestino,
            monedaOrigen,
            cotizacion,
            usuarioLocal,
            ubicacionesMap
        ]);

        const guardarConfiguracion = async (nuevosDatos) => {
            const nombreLimpio = nuevosDatos.nombreViaje ?? nombreViaje;
            const portadaLimpia = nuevosDatos.portadaViaje ?? portadaViaje;
            const destinoLimpio = nuevosDatos.monedaDestino ?? monedaDestino ?? 'ARS';
            const origenLimpio = nuevosDatos.monedaOrigen ?? monedaOrigen ?? 'USD';
            const cotizacionLimpia = normalizarCotizacion(
                nuevosDatos.cotizacion ?? cotizacion,
                destinoLimpio,
                origenLimpio
            );

            let usuarioActualizado = usuarioLocal;
            if (nuevosDatos.usuario) {
                usuarioActualizado = normalizarUsuario(
                    { ...usuarioLocal, ...nuevosDatos.usuario },
                    usuarioLocal.id || Date.now()
                );
                setUsuarioLocal(usuarioActualizado);
                localStorage.setItem('viaje_usuario_local', JSON.stringify(usuarioActualizado));
            }

            const payload = {
                nombreViaje: nombreLimpio,
                portadaViaje: portadaLimpia,
                monedaDestino: destinoLimpio,
                monedaOrigen: origenLimpio,
                cotizacion: cotizacionLimpia
            };

            if (usuarioActualizado?.nombre) {
                const listaSegura = Array.isArray(participantesList) ? participantesList : [];
                const existe = listaSegura.some(p => p.id === usuarioActualizado.id);
                const participantesActualizados = existe
                    ? listaSegura.map(p => (p.id === usuarioActualizado.id ? normalizarParticipante({ ...p, ...usuarioActualizado }) : normalizarParticipante(p)))
                    : [...listaSegura.map(normalizarParticipante), normalizarParticipante(usuarioActualizado)];

                setParticipantesList(participantesActualizados);
                payload.participantes = participantesActualizados;
            }

            setNombreViaje(nombreLimpio);
            setPortadaViaje(portadaLimpia);
            setMonedaDestino(destinoLimpio);
            setMonedaOrigen(origenLimpio);
            setCotizacion(cotizacionLimpia);


            if (viajeDocRef) {
                await setDoc(viajeDocRef, payload, { merge: true });
            }
        };

        const agregarGasto = async (nuevoGasto) => {
            const pagadorNombre = (nuevoGasto?.pagadoPor || '').trim();
            let participantesActualizados = Array.isArray(participantesList)
                ? participantesList.map(normalizarParticipante)
                : [];

            if (pagadorNombre) {
                const target = pagadorNombre.toLowerCase();
                const yaExiste = participantesActualizados.some((p) => {
                    const nombreCompleto = `${p.nombre || ''} ${p.apellido || ''}`.trim().toLowerCase();
                    const soloNombre = (p.nombre || '').trim().toLowerCase();
                    const apodo = (p.apodo || '').trim().toLowerCase();

                    return (
                        target === nombreCompleto ||
                        target === soloNombre ||
                        (apodo && target === apodo)
                    );
                });

                if (!yaExiste) {
                    participantesActualizados.push(
                        normalizarParticipante({
                            id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            nombre: pagadorNombre,
                            apellido: '',
                            apodo: '',
                            alias: '',
                            descripcion: '',
                            fotoPerfil: ''
                        })
                    );
                }
            }

            const gastoNormalizado = {
                ...nuevoGasto,
                id: nuevoGasto?.id || `gasto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                pagadoPor: pagadorNombre || nuevoGasto?.pagadoPor || ''
            };

            const nuevaListaGastos = [gastoNormalizado, ...gastosList];

            setParticipantesList(participantesActualizados);
            setGastosList(nuevaListaGastos);

            if (viajeDocRef) {
                await setDoc(
                    viajeDocRef,
                    {
                        gastos: nuevaListaGastos,
                        participantes: participantesActualizados
                    },
                    { merge: true }
                );
            }
        };

        const eliminarGasto = async (gastoId, gastoFallback = null, indiceGlobal = -1) => {
            const listaActual = Array.isArray(gastosList) ? gastosList : [];
            if (listaActual.length === 0) return;

            const existePorId = gastoId !== undefined && gastoId !== null && gastoId !== ''
                ? listaActual.some((g) => g?.id === gastoId)
                : false;

            let gastoEliminadoObj = null;
            const nuevaListaGastos = listaActual.filter((g, idx) => {
                const esElBuscado = existePorId
                    ? g?.id === gastoId
                    : (gastoFallback && g === gastoFallback) || (indiceGlobal >= 0 && idx === indiceGlobal);

                if (esElBuscado && !gastoEliminadoObj) {
                    gastoEliminadoObj = g;
                    return false;
                }
                return true;
            });

            if (!gastoEliminadoObj || nuevaListaGastos.length === listaActual.length) return;

            const quienBorro = (usuarioLocal?.apodo || usuarioLocal?.nombre || '').trim();
            const ahora = new Date();
            const horaStr = ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
            const fechaStr = ahora.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });

            const registroEliminado = {
                ...gastoEliminadoObj,
                id: gastoEliminadoObj.id || `gasto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                eliminadoId: `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                eliminadoPor: quienBorro,
                eliminadoEl: `${fechaStr} ${horaStr}`
            };

            const historialActualizado = [
                registroEliminado,
                ...(Array.isArray(gastosEliminados) ? gastosEliminados : [])
            ].slice(0, MAX_HISTORIAL_ELIMINADOS);

            setGastosList(nuevaListaGastos);
            setGastosEliminados(historialActualizado);

            if (viajeDocRef) {
                await setDoc(
                    viajeDocRef,
                    {
                        gastos: nuevaListaGastos,
                        gastosEliminados: historialActualizado
                    },
                    { merge: true }
                );
            }
        };

        const restaurarGasto = async (itemEliminado) => {
            if (!itemEliminado) return;

            const { eliminadoId, eliminadoPor, eliminadoEl, ...gastoOriginal } = itemEliminado;
            const gastoRestaurado = {
                ...gastoOriginal,
                id: gastoOriginal.id || `gasto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
            };

            const listaActual = Array.isArray(gastosList) ? gastosList : [];
            const yaExiste = listaActual.some((g) => g?.id === gastoRestaurado.id);
            const nuevaListaGastos = yaExiste ? listaActual : [gastoRestaurado, ...listaActual];

            const historialActual = Array.isArray(gastosEliminados) ? gastosEliminados : [];
            const nuevoHistorial = historialActual.filter((item) =>
                eliminadoId ? item.eliminadoId !== eliminadoId : item !== itemEliminado
            );

            setGastosList(nuevaListaGastos);
            setGastosEliminados(nuevoHistorial);

            if (viajeDocRef) {
                await setDoc(
                    viajeDocRef,
                    {
                        gastos: nuevaListaGastos,
                        gastosEliminados: nuevoHistorial
                    },
                    { merge: true }
                );
            }
        };

        const agregarParticipante = async (nuevoParticipante) => {
            const participanteLimpio = normalizarParticipante(nuevoParticipante);
            const nuevaLista = [...participantesList.map(normalizarParticipante), participanteLimpio];
            setParticipantesList(nuevaLista);
            if (viajeDocRef) {
                await setDoc(viajeDocRef, { participantes: nuevaLista }, { merge: true });
            }
        };

        const sincronizarUsuarioEnGrupo = async (datosUsuario) => {
            if (!datosUsuario || !datosUsuario.nombre?.trim()) return;

            const usuarioCompleto = normalizarUsuario(
                { ...usuarioLocal, ...datosUsuario },
                usuarioLocal.id || Date.now()
            );

            setUsuarioLocal(usuarioCompleto);
            localStorage.setItem('viaje_usuario_local', JSON.stringify(usuarioCompleto));

            const listaSegura = Array.isArray(participantesList) ? participantesList : [];
            const existe = listaSegura.some(p => p.id === usuarioCompleto.id);

            const nuevaLista = existe
                ? listaSegura.map(p => (p.id === usuarioCompleto.id ? normalizarParticipante({ ...p, ...usuarioCompleto }) : normalizarParticipante(p)))
                : [...listaSegura.map(normalizarParticipante), normalizarParticipante(usuarioCompleto)];

            setParticipantesList(nuevaLista);

            if (viajeDocRef) {
                await setDoc(viajeDocRef, { participantes: nuevaLista }, { merge: true });
            }
        };

        const actualizarUbicacionIntegrante = async (participanteId, datosUbicacion) => {
            const idFinal = participanteId || usuarioLocal?.id;
            if (!idFinal || !datosUbicacion) return;

            const latNum = Number(datosUbicacion.lat);
            const lngNum = Number(datosUbicacion.lng);
            if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

            const estadoLimpio = datosUbicacion.estadoAlerta || 'normal';
            const destinoLimpio =
                estadoLimpio === 'normal' ? '' : String(datosUbicacion.destinoNombre ?? '').trim();
            const rescatistaIdLimpio =
                estadoLimpio === 'normal' ? '' : String(datosUbicacion.rescatistaId ?? '').trim();
            const rescatistaNombreLimpio =
                estadoLimpio === 'normal' ? '' : String(datosUbicacion.rescatistaNombre ?? '').trim();
            const siguienteMapa = {
                ...ubicacionesMap,
                [idFinal]: {
                    lat: latNum,
                    lng: lngNum,
                    precision: datosUbicacion.precision ?? null,
                    hora:
                        datosUbicacion.hora ||
                        new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
                    actualizadoEn: datosUbicacion.actualizadoEn || Date.now(),
                    estadoAlerta: estadoLimpio,
                    destinoNombre: destinoLimpio,
                    rescatistaId: rescatistaIdLimpio,
                    rescatistaNombre: rescatistaNombreLimpio,
                }
            };

            setUbicacionesMap(siguienteMapa);

            if (viajeDocRef) {
                await setDoc(viajeDocRef, { ubicaciones: siguienteMapa }, { merge: true });
            }
        };

        const agregarPuntoBase = async (nuevoPunto) => {
            if (!nuevoPunto?.nombre?.trim()) return;
            const latNum = Number(nuevoPunto.lat);
            const lngNum = Number(nuevoPunto.lng);
            if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

            const puntoLimpio = {
                id: `punto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                nombre: nuevoPunto.nombre.trim(),
                direccion: String(nuevoPunto.direccion || '').trim(),
                tipo: nuevoPunto.tipo || 'hospedaje',
                lat: latNum,
                lng: lngNum,
                creadoPor: (usuarioLocal?.apodo || usuarioLocal?.nombre || 'Viajero').trim(),
                hora: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
            };

            const nuevaLista = [puntoLimpio, ...puntosBase];
            setPuntosBase(nuevaLista);
            try {
                localStorage.setItem(STORAGE_PUNTOS_KEY, JSON.stringify(nuevaLista));
            } catch { }



            if (viajeDocRef) {
                try {
                    await setDoc(viajeDocRef, { puntosBase: nuevaLista }, { merge: true });
                } catch { }
            }
        };

        const eliminarPuntoBase = async (puntoId) => {
            const nuevaLista = puntosBase.filter((p) => p.id !== puntoId);
            setPuntosBase(nuevaLista);
            try {
                localStorage.setItem(STORAGE_PUNTOS_KEY, JSON.stringify(nuevaLista));
            } catch { }


            if (viajeDocRef) {
                try {
                    await setDoc(viajeDocRef, { puntosBase: nuevaLista }, { merge: true });
                } catch { }
            }
        };


        // Reinicia gastos y participantes en Firestore, manteniendo al usuario actual si ya tiene perfil
        const reiniciarViaje = async (nuevoNombre = 'Nuevo Viaje') => {
            const esEn = idioma === 'en';

            // 1) Candado de seguridad: si está en un grupo compartido, solo el Organizador con licencia puede reiniciar
            if (viajeId && !licenciaActiva?.codigo) {
                alert(
                    esEn
                        ? 'Only an Organizer with an active license can reset a shared trip.'
                        : 'Solo un Organizador con licencia activa puede reiniciar un viaje compartido.'
                );
                return;
            }

            // 2) Confirmación bilingüe antes de borrar datos
            const confirmar = window.confirm(
                esEn
                    ? 'Do you want to reset the trip? Expenses, participants, locations, and previous insurance details will be cleared, while keeping your profile, ID, and emergency contact.'
                    : '¿Querés reiniciar el viaje? Se limpiarán gastos, participantes, ubicaciones y la póliza del viaje anterior, conservando tu perfil, documento y contacto de emergencia.'
            );
            if (!confirmar) return;

            const nombreLimpio = (typeof nuevoNombre === 'string' && nuevoNombre.trim())
                ? nuevoNombre.trim()
                : (esEn ? 'New Trip' : 'Nuevo Viaje');

            const tienePerfil = Boolean(usuarioLocal?.nombre && usuarioLocal.nombre.trim() !== '');
            const usuarioBase = tienePerfil
                ? normalizarUsuario(usuarioLocal, usuarioLocal.id || Date.now())
                : null;

            const asistenciaAnterior = usuarioBase?.asistencia || {};

            const usuarioInicial = usuarioBase
                ? {
                    ...usuarioBase,
                    asistencia: {
                        ...ASISTENCIA_DEFAULT,
                        documentoUrl: asistenciaAnterior.documentoUrl || '',
                        contactoEmergenciaNombre: asistenciaAnterior.contactoEmergenciaNombre || '',
                        contactoEmergenciaTelefono: asistenciaAnterior.contactoEmergenciaTelefono || ''
                    }
                }
                : null;

            const participantesIniciales = usuarioInicial ? [normalizarParticipante(usuarioInicial)] : [];

            try {
                if (usuarioInicial) {
                    setUsuarioLocal(usuarioInicial);
                    try {
                        localStorage.setItem('viaje_usuario_local', JSON.stringify(usuarioInicial));
                    } catch { }
                }

                // 3) Solo escribe en Firestore si existe viajeDocRef (en modoSolo se queda local)
                if (viajeDocRef) {
                    await setDoc(viajeDocRef, {
                        nombreViaje: nombreLimpio,
                        portadaViaje: PORTADA_DEFAULT,
                        monedaDestino,
                        monedaOrigen,
                        cotizacion,
                        gastos: [],
                        gastosEliminados: [],
                        participantes: participantesIniciales,
                        ubicaciones: {},
                        puntosBase: []
                    });
                }

                // 4) Limpia respaldos locales del viaje anterior (conserva licencia y perfil)
                [
                    'viaje_state',
                    'viaje_gastos',
                    'viaje_participantes',
                    'viaje_ubicaciones',
                    'viaje_ubicacion_pendiente',
                    STORAGE_PUNTOS_KEY,
                    'viajando_respaldo_comprobante',
                    'viaje_solo_nombre',
                    'viaje_solo_portada',
                    'viaje_solo_participantes',
                    'viaje_solo_gastos'
                ].forEach((clave) => {
                    try {
                        localStorage.removeItem(clave);
                    } catch {
                        // Ignorar errores de storage
                    }
                });

                setNombreViaje(nombreLimpio);
                setPortadaViaje(PORTADA_DEFAULT);
                setGastosList([]);
                setGastosEliminados([]);
                setParticipantesList(participantesIniciales);
                setUbicacionesMap({});
                setPuntosBase([]);

                if (!viajeDocRef) {
                    try {
                        localStorage.setItem('viaje_solo_nombre', nombreLimpio);
                        localStorage.setItem('viaje_solo_portada', PORTADA_DEFAULT);
                        localStorage.setItem('viaje_solo_participantes', JSON.stringify(participantesIniciales));
                        localStorage.setItem('viaje_solo_gastos', JSON.stringify([]));
                    } catch { }
                }

                alert(
                    esEn
                        ? 'Trip reset. You can now enter the details for the new trip.'
                        : 'Viaje reiniciado. Ya pueden cargar los datos del nuevo viaje.'
                );
            } catch (error) {
                console.error('Error al reiniciar el viaje:', error);
                alert(
                    esEn
                        ? 'Could not reset the trip. Check your internet connection.'
                        : 'No se pudo reiniciar el viaje. Revisá la conexión a internet.'
                );
            }
        };

        // ==========================================
        // CÁLCULOS FINANCIEROS Y DEUDAS
        // ==========================================
        const totalGastos = gastosList.reduce((acc, item) => acc + Number(item.monto || 0), 0);
        const cuotaPorPersona = participantesList.length > 0 ? totalGastos / participantesList.length : 0;

        const balanceParticipantes = participantesList.map(p => {
            const participante = normalizarParticipante(p);
            const nombreCompleto = `${participante.nombre || ''} ${participante.apellido || ''}`.trim().toLowerCase();
            const soloNombre = (participante.nombre || '').trim().toLowerCase();
            const apodo = (participante.apodo || '').trim().toLowerCase();

            const totalPagado = gastosList
                .filter(gasto => {
                    const pagadorGasto = (gasto.pagadoPor || '').trim().toLowerCase();
                    if (!pagadorGasto) return false;

                    return (
                        (nombreCompleto && pagadorGasto === nombreCompleto) ||
                        (soloNombre && pagadorGasto === soloNombre) ||
                        (apodo && pagadorGasto === apodo)
                    );
                })
                .reduce((sum, gasto) => sum + Number(gasto.monto || 0), 0);

            const saldo = totalPagado - cuotaPorPersona;

            return {
                ...participante,
                totalPagado,
                saldo
            };
        });

        const calcularTransferencias = () => {
            let deudores = balanceParticipantes
                .filter(p => p.saldo < -0.01)
                .map(p => ({ ...p, saldoRestante: Math.abs(p.saldo) }));
            let acreedores = balanceParticipantes
                .filter(p => p.saldo > 0.01)
                .map(p => ({ ...p, saldoRestante: p.saldo }));

            let transferencias = [];
            let d = 0;
            let a = 0;

            while (d < deudores.length && a < acreedores.length) {
                let deudor = deudores[d];
                let acreedor = acreedores[a];
                let montoAPagar = Math.min(deudor.saldoRestante, acreedor.saldoRestante);

                if (montoAPagar > 0) {
                    transferencias.push({
                        de: deudor.nombre || deudor.apodo,
                        para: acreedor.nombre || acreedor.apodo,
                        alias: acreedor.alias || '',
                        descripcion: acreedor.descripcion || '',
                        monto: Number(montoAPagar.toFixed(2))
                    });
                }

                deudor.saldoRestante -= montoAPagar;
                acreedor.saldoRestante -= montoAPagar;

                if (deudor.saldoRestante < 0.01) d++;
                if (acreedor.saldoRestante < 0.01) a++;
            }

            return transferencias;
        };

        const pagosSugeridos = calcularTransferencias();

        const contextValue = useMemo(() => ({
            viajeState,
            gastosList,
            gastosEliminados,
            participantes: participantesList,
            totalGastos,
            cuotaPorPersona,
            balanceParticipantes,
            pagosSugeridos,
            isConfigOpen,
            ubicaciones: ubicacionesMap,
            puntosBase,
            viajeId,
            modoSolo,
            licenciaActiva,
            gruposRecientes,
            quitarGrupoReciente,
            idioma,
            cambiarIdioma,
            conectarAViajeGrupal,
            activarLicencia,
            crearViajeGrupal,
            salirDelViajeGrupal,
            construirLinkViaje,
            agregarPuntoBase,
            eliminarPuntoBase,
            actualizarUbicacionIntegrante,
            setIsConfigOpen,
            guardarConfiguracion,
            agregarGasto,
            eliminarGasto,
            restaurarGasto,
            agregarParticipante,
            sincronizarUsuarioEnGrupo,
            reiniciarViaje
        }), [
            viajeState,
            gastosList,
            gastosEliminados,
            participantesList,
            totalGastos,
            cuotaPorPersona,
            balanceParticipantes,
            pagosSugeridos,
            isConfigOpen,
            ubicacionesMap,
            puntosBase,
            viajeId,
            modoSolo,
            licenciaActiva,
            gruposRecientes,
            idioma
        ]);

        return (
            <ViajeContext.Provider value={contextValue}>
                {children}
            </ViajeContext.Provider>
        );
    };

    export const useViaje = () => {
        const context = useContext(ViajeContext);
        if (!context) {
            throw new Error('useViaje debe ser usado dentro de un ViajeProvider');
        }
        return context;
    };