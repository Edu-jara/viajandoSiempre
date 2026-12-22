import React, { useState, useEffect, useRef } from 'react';
import { X, Camera, MapPin, User, Check, Compass, Users, UserPlus, RotateCcw } from 'lucide-react';
import { useViaje } from '../../context/ViajeContext';
import { subirImagenACloudinary } from '../../utils/cloudinary';
import ConfigMonedas from './ConfigMonedas';


const CLAVES_RESPALDO = {
    comprobante: 'viajando_respaldo_comprobante',
    documento: 'viajando_respaldo_documento'
};

const leerArchivoComoDataUrl = (file) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });

export const guardarRespaldoLocal = async (tipo, file) => {
    const clave = CLAVES_RESPALDO[tipo];
    if (!clave || !file) return false;

    try {
        const dataUrl = await leerArchivoComoDataUrl(file);
        localStorage.setItem(clave, dataUrl);
        return true;
    } catch (error) {
        // Si la imagen es muy grande para localStorage (QuotaExceededError),
        // no frenamos la subida a Cloudinary ni el guardado del viaje.
        console.warn(`No se pudo guardar respaldo local de ${tipo}:`, error);
        return false;
    }
};
export const limpiarRespaldoLocal = (clave) => {
    if (!clave) return;
    try {
        localStorage.removeItem(clave);
    } catch (error) {
        console.warn(`No se pudo eliminar ${clave} de localStorage:`, error);
    }
};


const obtenerRespaldoSeguro = (clave) => {
    try {
        return localStorage.getItem(clave) || '';
    } catch {
        return '';
    }
};


const ConfiguracionModal = ({ isOpen, onClose, viajeState: viajeStateProp, onGuardar }) => {
    const {
        participantes,
        agregarParticipante,
        sincronizarUsuarioEnGrupo,
        reiniciarViaje,
        viajeState,
        viajeId,
        modoSolo,
        licenciaActiva,
        activarLicencia,
        crearViajeGrupal,
        salirDelViajeGrupal,
        construirLinkViaje,
        gruposRecientes = [],
        conectarAViajeGrupal,
        idioma = 'es',
        cambiarIdioma
    } = useViaje();

    const esIngles = idioma === 'en';
    const t = (es, en) => (esIngles ? en : es);

    const defaultFormData = {
        nombreViaje: '',
        portadaViaje: '',
        monedaDestino: 'ARS', // Moneda del país donde vacacionan
        monedaOrigen: 'USD',  // Moneda de origen del usuario
        cotizacion: 1,        // 1 monedaOrigen = X monedaDestino
        usuario: {
            id: `user_${Date.now()}`,
            nombre: '',
            apellido: '',
            apodo: '',
            alias: '',
            descripcion: '',
            fotoPerfil: ''
        }
    };

    const [formData, setFormData] = useState(() => ({
        ...defaultFormData,
        ...(viajeState || {}),
        monedaDestino: viajeState?.monedaDestino || defaultFormData.monedaDestino,
        monedaOrigen: viajeState?.monedaOrigen || defaultFormData.monedaOrigen,
        cotizacion: viajeState?.cotizacion ?? defaultFormData.cotizacion,
        usuario: {
            ...defaultFormData.usuario,
            ...(viajeState?.usuario || {}),
            asistencia: {
                aseguradora: '',
                numeroPoliza: '',
                telefono24hs: '',
                whatsapp: '',
                contactoEmergenciaNombre: '',
                contactoEmergenciaTelefono: '',
                comprobanteUrl: '',
                documentoUrl: '',
                ...(viajeState?.usuario?.asistencia || {})
            }
        }
    }));
    const [nuevoAmigo, setNuevoAmigo] = useState({
        nombre: '',
        apellido: '',
        apodo: '',
        alias: '',
        descripcion: '',
        fotoPerfil: ''
    });

    const LINK_MERCADO_PAGO = 'https://mpago.la/TU_LINK_ARGENTINA';
    const LINK_GUMROAD_USD = 'https://tuusuario.gumroad.com/l/group-trip-license';
    const WHATSAPP_SOPORTE = '5492215340285';

    const [nombreNuevoViaje, setNombreNuevoViaje] = useState('');
    const [isEditandoPerfil, setIsEditandoPerfil] = useState(false);

    const fileInputPortadaRef = useRef(null);
    const fileInputPerfilRef = useRef(null);
    const fileInputAmigoRef = useRef(null);

    const [subiendoFoto, setSubiendoFoto] = useState(false);

    const fileInputComprobanteRef = useRef(null);
    const fileInputDocumentoRef = useRef(null);
    const [mostrarSeguroEnPerfil, setMostrarSeguroEnPerfil] = useState(false);


    const respaldoDocumento = obtenerRespaldoSeguro('viajando_respaldo_documento');
    const srcDocumentoPreview = formData?.usuario?.asistencia?.documentoUrl || respaldoDocumento;

    const respaldoComprobante = obtenerRespaldoSeguro('viajando_respaldo_comprobante');
    const srcComprobantePreview = formData?.usuario?.asistencia?.comprobanteUrl || respaldoComprobante;
    const [codigoLicencia, setCodigoLicencia] = useState('');
    const [nombreNuevoGrupo, setNombreNuevoGrupo] = useState('');
    const [estadoLicencia, setEstadoLicencia] = useState(null);
    const [estadoGrupo, setEstadoGrupo] = useState(null);
    const [cargandoLicencia, setCargandoLicencia] = useState(false);
    const [creandoGrupo, setCreandoGrupo] = useState(false);
    const [copiadoLink, setCopiadoLink] = useState(false);


    const linkInvitacion = viajeId ? construirLinkViaje(viajeId) : '';

    useEffect(() => {
        if (licenciaActiva?.codigo) {
            setCodigoLicencia(licenciaActiva.codigo);
        }
    }, [licenciaActiva?.codigo]);



    useEffect(() => {
        if (!isOpen) return;

        const baseAsistencia = {
            aseguradora: '',
            numeroPoliza: '',
            telefono24hs: '',
            whatsapp: '',
            comprobanteUrl: '',
            documentoUrl: '',
            contactoEmergenciaNombre: '',
            contactoEmergenciaTelefono: ''
        };


        const usuarioOrigen = viajeState?.usuario;

        setFormData({
            nombreViaje: viajeState?.nombreViaje || t('Mi Viaje', 'My Trip'),
            portadaViaje: viajeState?.portadaViaje || '',
            monedaDestino: viajeState?.monedaDestino || defaultFormData.monedaDestino,
            monedaOrigen: viajeState?.monedaOrigen || defaultFormData.monedaOrigen,
            cotizacion: viajeState?.cotizacion ?? 1,
            participantes: Array.isArray(viajeState?.participantes) ? viajeState.participantes : [],
            usuario: usuarioOrigen
                ? {
                    ...usuarioOrigen,
                    asistencia: {
                        ...baseAsistencia,
                        ...(usuarioOrigen.asistencia || {})
                    }
                }
                : {
                    id: null,
                    nombre: '',
                    apellido: '',
                    apodo: '',
                    fotoUrl: '',
                    aliasCbu: '',
                    asistencia: baseAsistencia
                }
        });
    }, [isOpen, viajeState]);

    if (!isOpen) return null;

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (['nombre', 'apellido', 'apodo', 'alias', 'descripcion'].includes(name)) {
            setFormData(prev => ({
                ...prev,
                usuario: { ...(prev?.usuario || {}), [name]: value }
            }));
        } else {
            setFormData(prev => ({ ...prev, [name]: value }));
        }
    };

    const handlePerfilChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSubiendoFoto(true);
        try {
            const urlPerfil = await subirImagenACloudinary(file, "viajando-siempre/perfiles");
            setFormData(prev => ({
                ...prev,
                usuario: {
                    ...(prev?.usuario || {}),
                    fotoPerfil: urlPerfil
                }
            }));
        } catch (error) {
            console.error("Error al subir la foto de perfil a Cloudinary:", error);
            alert(t('No se pudo subir la foto de perfil. Probá de nuevo.', 'Could not upload profile photo. Please try again.'));
        } finally {
            setSubiendoFoto(false);
            e.target.value = "";
        }
    };

    const handlePortadaChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSubiendoFoto(true);
        try {
            const urlPortada = await subirImagenACloudinary(file, "viajando-siempre/portadas");
            setFormData(prev => ({ ...prev, portadaViaje: urlPortada }));
        } catch (error) {
            console.error("Error al subir la portada a Cloudinary:", error);
            alert(t('No se pudo subir la imagen de portada. Probá de nuevo.', 'Could not upload cover photo. Please try again.'));
        } finally {
            setSubiendoFoto(false);
            e.target.value = "";
        }
    };

    const handleAmigoFotoChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSubiendoFoto(true);
        try {
            const urlAmigo = await subirImagenACloudinary(file, "viajando-siempre/integrantes");
            setNuevoAmigo(prev => ({ ...prev, fotoPerfil: urlAmigo }));
        } catch (error) {
            console.error("Error al subir la foto del integrante a Cloudinary:", error);
            alert(t('No se pudo subir la foto del integrante. Probá de nuevo.', 'Could not upload member photo. Please try again.'));
        } finally {
            setSubiendoFoto(false);
            e.target.value = "";
        }
    };

    const handleSumarAmigo = async (e) => {
        e.preventDefault();
        if (!nuevoAmigo.nombre.trim()) {
            alert(t('Por lo menos ingresa el nombre del integrante', 'Please enter at least the member\'s first name'));
            return;
        }

        await agregarParticipante({
            id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            nombre: nuevoAmigo.nombre.trim(),
            apellido: (nuevoAmigo.apellido || '').trim(),
            apodo: (nuevoAmigo.apodo || '').trim(),
            alias: (nuevoAmigo.alias || '').trim(),
            descripcion: (nuevoAmigo.descripcion || '').trim(),
            fotoPerfil: nuevoAmigo.fotoPerfil || ''
        });

        setNuevoAmigo({
            nombre: '',
            apellido: '',
            apodo: '',
            alias: '',
            descripcion: '',
            fotoPerfil: ''
        });
    };

    const handleReiniciarClick = async () => {
        if (typeof reiniciarViaje !== 'function') return;
        const nombreAUsar = nombreNuevoViaje.trim() || 'Nuevo Viaje';
        await reiniciarViaje(nombreAUsar);
        setNombreNuevoViaje('');
        onClose();
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            if (nuevoAmigo?.nombre?.trim()) {
                await agregarParticipante({
                    id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    nombre: nuevoAmigo.nombre.trim(),
                    apellido: (nuevoAmigo.apellido || '').trim(),
                    apodo: (nuevoAmigo.apodo || '').trim(),
                    alias: (nuevoAmigo.alias || '').trim(),
                    descripcion: (nuevoAmigo.descripcion || '').trim(),
                    fotoPerfil: nuevoAmigo.fotoPerfil || ''
                });
                setNuevoAmigo({
                    nombre: '',
                    apellido: '',
                    apodo: '',
                    alias: '',
                    descripcion: '',
                    fotoPerfil: ''
                });
            }

            const destinoFinal = formData?.monedaDestino || 'ARS';
            const origenFinal = formData?.monedaOrigen || 'USD';
            const cotizacionNum = Number(formData?.cotizacion);
            const cotizacionFinal =
                destinoFinal === origenFinal
                    ? 1
                    : Number.isFinite(cotizacionNum) && cotizacionNum > 0
                        ? cotizacionNum
                        : 1;

            const datosMoneda = {
                monedaDestino: destinoFinal,
                monedaOrigen: origenFinal,
                cotizacion: cotizacionFinal
            };

            const usuarioActual = formData?.usuario || {};
            const asistenciaFinal = {
                aseguradora: '',
                numeroPoliza: '',
                telefono24hs: '',
                whatsapp: '',
                contactoEmergenciaNombre: '',
                contactoEmergenciaTelefono: '',
                comprobanteUrl: '',
                documentoUrl: '',
                ...(viajeState?.usuario?.asistencia || {}),
                ...(usuarioActual.asistencia || {})
            };

            if (usuarioActual?.nombre && usuarioActual.nombre.trim() !== '') {
                const usuarioIdFinal = usuarioActual.id || viajeState?.usuario?.id || `local_user_${Date.now()}`;

                const usuarioConId = {
                    ...usuarioActual,
                    id: usuarioIdFinal,
                    nombre: usuarioActual.nombre.trim(),
                    apellido: (usuarioActual.apellido || '').trim(),
                    apodo: (usuarioActual.apodo || '').trim(),
                    alias: (usuarioActual.alias || '').trim(),
                    descripcion: (usuarioActual.descripcion || '').trim(),
                    fotoPerfil: usuarioActual.fotoPerfil || '',
                    asistencia: asistenciaFinal
                };

                const viajeActualizado = {
                    ...formData,
                    ...datosMoneda,
                    usuario: usuarioConId
                };

                if (typeof onGuardar === 'function') {
                    await onGuardar(viajeActualizado);
                }

                if (typeof sincronizarUsuarioEnGrupo === 'function') {
                    await sincronizarUsuarioEnGrupo(usuarioConId);
                }
            } else if (typeof onGuardar === 'function') {
                await onGuardar({
                    ...formData,
                    ...datosMoneda,
                    usuario: {
                        ...usuarioActual,
                        asistencia: asistenciaFinal
                    }
                });
            }

            onClose();
        } catch (error) {
            console.error("Error crítico al guardar la configuración:", error);
            alert(t(
                'Ocurrió un error al guardar los cambios. Revisa los datos e intenta nuevamente.',
                'An error occurred while saving changes. Check your details and try again.'
            ));
        }
    };


    const handleAsistenciaChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            usuario: {
                ...(prev?.usuario || {}),
                asistencia: {
                    ...(prev?.usuario?.asistencia || {}),
                    [name]: value
                }
            }
        }));
    };

    const handleComprobanteChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSubiendoFoto(true);
        try {
            await guardarRespaldoLocal('comprobante', file);
            const urlComprobante = await subirImagenACloudinary(file, "viajando-siempre/seguros");
            setFormData((prev) => ({
                ...prev,
                usuario: {
                    ...(prev?.usuario || {}),
                    asistencia: {
                        ...(prev?.usuario?.asistencia || {}),
                        comprobanteUrl: urlComprobante
                    }
                }
            }));
        } catch (error) {
            console.error("Error al subir el comprobante:", error);
            alert(t('No se pudo subir la foto del comprobante. Probá de nuevo.', 'Could not upload receipt photo. Please try again.'));
        } finally {
            setSubiendoFoto(false);
            e.target.value = "";
        }
    };

    const handleDocumentoChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSubiendoFoto(true);
        try {
            await guardarRespaldoLocal('documento', file);
            const urlDocumento = await subirImagenACloudinary(file, "viajando-siempre/documentos");
            setFormData((prev) => ({
                ...prev,
                usuario: {
                    ...(prev?.usuario || {}),
                    asistencia: {
                        ...(prev?.usuario?.asistencia || {}),
                        documentoUrl: urlDocumento
                    }
                }
            }));
        } catch (error) {
            console.error("Error al subir la foto del pasaporte/DNI:", error);
            alert(t('No se pudo subir la foto del documento. Probá de nuevo.', 'Could not upload ID photo. Please try again.'));
        } finally {
            setSubiendoFoto(false);
            e.target.value = "";
        }
    };

    const handleQuitarComprobante = () => {
        limpiarRespaldoLocal('viajando_respaldo_comprobante');
        setFormData((prev) => ({
            ...prev,
            usuario: {
                ...(prev?.usuario || {}),
                asistencia: {
                    ...(prev?.usuario?.asistencia || {}),
                    comprobanteUrl: ''
                }
            }
        }));
    };

    const handleQuitarDocumento = () => {
        limpiarRespaldoLocal('viajando_respaldo_documento');
        setFormData((prev) => ({
            ...prev,
            usuario: {
                ...(prev?.usuario || {}),
                asistencia: {
                    ...(prev?.usuario?.asistencia || {}),
                    documentoUrl: ''
                }
            }
        }));
    };





    const handleActivarLicencia = async (e) => {
        e.preventDefault();
        const codigoLimpio = codigoLicencia.trim().toUpperCase();
        if (!codigoLimpio) {
            setEstadoLicencia({
                ok: false,
                mensaje: t('Ingresá un código de licencia.', 'Enter a license key.')
            });
            return;
        }

        setCargandoLicencia(true);
        setEstadoLicencia(null);
        const res = await activarLicencia(codigoLimpio);
        setEstadoLicencia(res);
        setCargandoLicencia(false);
    };

    const handleCrearGrupo = async (e) => {
        e.preventDefault();
        const nombreLimpio = nombreNuevoGrupo.trim() || formData?.nombreViaje?.trim() || 'Viaje Grupal';

        setCreandoGrupo(true);
        setEstadoGrupo(null);
        const res = await crearViajeGrupal(nombreLimpio);
        if (res?.ok) {
            setNombreNuevoGrupo('');
            setEstadoGrupo({
                ok: true,
                mensaje: t(
                    '¡Viaje grupal creado! Ya podés copiar el link o compartirlo por WhatsApp.',
                    'Group trip created! You can now copy the link or share it on WhatsApp.'
                )
            });
        } else {
            setEstadoGrupo({
                ok: false,
                mensaje: res?.mensaje || t('No se pudo crear el viaje grupal.', 'Could not create the group trip.')
            });
        }
        setCreandoGrupo(false);
    };

    const handleCopiarLink = async () => {
        if (!linkInvitacion) return;
        try {
            await navigator.clipboard.writeText(linkInvitacion);
            setCopiadoLink(true);
            setTimeout(() => setCopiadoLink(false), 2000);
        } catch {
            setEstadoGrupo({
                ok: false,
                mensaje: t(
                    'No se pudo copiar el link. Seleccioná y copiá el enlace manualmente.',
                    'Could not copy the link. Please select and copy it manually.'
                )
            });
        }
    };

    const handleCompartirWhatsApp = () => {
        if (!linkInvitacion) return;
        const titulo = formData?.nombreViaje || viajeState?.nombreViaje || 'Viaje Grupal';
        const texto = t(
            `Sumate al viaje "${titulo}" en Viajando Siempre: ${linkInvitacion}`,
            `Join the trip "${titulo}" on Viajando Siempre: ${linkInvitacion}`
        );
        window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
    };

    return (
        <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md transition-opacity">

            {/* Inputs de archivos ocultos */}
            <input type="file" ref={fileInputPortadaRef} onChange={handlePortadaChange} accept="image/*" className="hidden" />
            <input type="file" ref={fileInputPerfilRef} onChange={handlePerfilChange} accept="image/*" className="hidden" />
            <input type="file" ref={fileInputAmigoRef} onChange={handleAmigoFotoChange} accept="image/*" className="hidden" />
            <input type="file" ref={fileInputComprobanteRef} onChange={handleComprobanteChange} accept="image/*" className="hidden" />
            <input type="file" ref={fileInputDocumentoRef} onChange={handleDocumentoChange} accept="image/*" className="hidden" />

            <div className="w-full max-w-lg max-h-[85vh] bg-zinc-900 border border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 mb-2 sm:mb-0">

                {/* Header Superior Fijo */}
                <div className="flex items-center justify-between px-6 py-4 bg-zinc-900/90 border-b border-zinc-800/80 backdrop-blur-md shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                            <Compass className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-sm font-black text-white tracking-wide"> {t('Configuración del Viaje', 'Trip Settings')} </h2>
                            <p className="text-[11px] text-zinc-400"> {t('Personaliza tu grupo y tu identidad', 'Customize your group and profile')} </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-xl p-0.5 text-[10px] font-bold">
                            <button
                                type="button"
                                onClick={() => cambiarIdioma('es')}
                                className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${!esIngles ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
                                    }`}
                            >
                                ES
                            </button>
                            <button
                                type="button"
                                onClick={() => cambiarIdioma('en')}
                                className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${esIngles ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
                                    }`}
                            >
                                EN
                            </button>
                        </div>

                        <button
                            onClick={onClose}
                            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                            type="button"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Contenido con Scroll Custom */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">

                    {/* FORMULARIO PRINCIPAL */}
                    <form onSubmit={handleSubmit} className="space-y-6">

                        {/* SECCIÓN 1: DATOS DEL VIAJE */}
                        <div className="bg-zinc-950/50 border border-zinc-800/70 rounded-2xl p-4 sm:p-5 space-y-4">
                            <div className="flex items-center gap-2 pb-3 border-b border-zinc-800/60">
                                <MapPin className="w-4 h-4 text-amber-500" />
                                <h3 className="text-xs font-extrabold text-amber-400 uppercase tracking-widest">
                                    {t('1. Configuración del Viaje', '1. Trip Details')}
                                </h3>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
                                    {t('Nombre del Viaje o Grupo', 'Trip or Group Name')}
                                </label>
                                <input
                                    type="text"
                                    name="nombreViaje"
                                    value={formData?.nombreViaje || ''}
                                    onChange={handleChange}
                                    placeholder={t('Ej: Mendoza 2026...', 'E.g., Mendoza 2026...')}
                                    className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-sm font-medium focus:outline-none focus:border-amber-500 transition-all"
                                    required
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
                                    {t('Foto de Portada del Viaje', 'Trip Cover Photo')}
                                </label>
                                <div
                                    onClick={() => fileInputPortadaRef.current?.click()}
                                    className="relative h-36 w-full rounded-2xl overflow-hidden border border-zinc-800 cursor-pointer group bg-zinc-900 bg-cover bg-center flex items-center justify-center transition-all hover:border-amber-500/50"
                                    style={{
                                        backgroundImage: (formData?.portadaViaje && typeof formData.portadaViaje === 'string' && formData.portadaViaje.trim() !== '')
                                            ? `url("${formData.portadaViaje}")`
                                            : undefined
                                    }}
                                >
                                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-[2px]">
                                        <span className="text-xs font-bold text-white flex items-center gap-2 bg-zinc-900/90 px-4 py-2 rounded-full border border-zinc-700 shadow-lg">
                                            <Camera className="w-4 h-4 text-amber-400" /> {t('Cambiar portada', 'Change cover')}
                                        </span>
                                    </div>
                                    {!formData?.portadaViaje && (
                                        <div className="flex flex-col items-center gap-2 text-zinc-500">
                                            <div className="p-3 rounded-full bg-zinc-900 border border-zinc-800 text-amber-400">
                                                <Camera className="w-5 h-5" />
                                            </div>
                                            <span className="text-xs font-semibold text-zinc-400"> {t('Toca para subir foto de portada', 'Tap to upload cover photo')} </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <ConfigMonedas
                                monedaDestino={formData?.monedaDestino || 'ARS'}
                                monedaOrigen={formData?.monedaOrigen || 'USD'}
                                cotizacion={formData?.cotizacion ?? 1}
                                idioma={idioma}
                                onChange={({ monedaDestino, monedaOrigen, cotizacion }) =>
                                    setFormData((prev) => ({
                                        ...prev,
                                        monedaDestino,
                                        monedaOrigen,
                                        cotizacion
                                    }))
                                }
                            />
                        </div>

                        {/* SECCIÓN 2: PERFIL DE USUARIO */}
                        <div className="bg-zinc-950/50 border border-zinc-800/70 rounded-2xl p-4 sm:p-5 space-y-4">
                            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                                <div className="flex items-center gap-2">
                                    <User className="w-4 h-4 text-emerald-500" />
                                    <h3 className="text-xs font-extrabold text-emerald-400 uppercase tracking-widest">
                                        {t('2. Tu Identidad en el Grupo', '2. Your Group Profile')}
                                    </h3>
                                </div>

                                {!isEditandoPerfil ? (
                                    <button
                                        type="button"
                                        onClick={() => setIsEditandoPerfil(true)}
                                        className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-emerald-400 text-[11px] font-bold rounded-xl transition-all cursor-pointer"
                                    >
                                        {t('✏️ Editar Perfil', '✏️ Edit Profile')}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setIsEditandoPerfil(false)}
                                        className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 text-[11px] font-bold rounded-xl transition-all cursor-pointer"
                                    >
                                        {t('Cancelar', 'Cancel')}
                                    </button>
                                )}
                            </div>

                            {!isEditandoPerfil ? (
                                <div className="flex items-center justify-between p-3 bg-zinc-900/80 border border-zinc-800 rounded-2xl">
                                    <div className="flex items-center gap-3.5">
                                        <div
                                            className="w-12 h-12 rounded-xl bg-zinc-800 border border-emerald-500/30 overflow-hidden flex items-center justify-center text-sm font-black text-emerald-400 bg-cover bg-center shrink-0 shadow-sm"
                                            style={{
                                                backgroundImage: formData?.usuario?.fotoPerfil ? `url("${formData.usuario.fotoPerfil}")` : undefined
                                            }}
                                        >
                                            {!formData?.usuario?.fotoPerfil && <User className="w-6 h-6 text-emerald-500" />}
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-white">
                                                {formData?.usuario?.nombre ? `${formData.usuario.nombre} ${formData.usuario.apellido || ''}`
                                                    : t('Sin configurar', 'Not set up')}
                                                {formData?.usuario?.apodo ? <span className="text-emerald-400 ml-1">({formData.usuario.apodo})</span> : ''}
                                            </p>
                                            <p className="text-[11px] text-zinc-400">
                                                {formData?.usuario?.nombre ? t('Perfil activo y guardado', 'Active and saved profile')
                                                    : t('Toca "Editar Perfil" para registrar tus datos', 'Tap "Edit Profile" to add your details')}
                                            </p>
                                            {(formData?.usuario?.alias || formData?.usuario?.descripcion) && (
                                                <p className="text-[11px] text-emerald-300/90 mt-0.5">
                                                    {[formData.usuario.alias, formData.usuario.descripcion].filter(Boolean).join(' · ')}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4 animate-in fade-in duration-200">
                                    <div className="flex items-center gap-4 py-1">
                                        <div
                                            onClick={() => fileInputPerfilRef.current?.click()}
                                            className="w-16 h-16 rounded-2xl bg-zinc-900 border-2 border-emerald-500/50 overflow-hidden cursor-pointer relative group flex items-center justify-center shrink-0 bg-cover bg-center transition-all hover:border-emerald-400"
                                            style={{
                                                backgroundImage: formData?.usuario?.fotoPerfil ? `url("${formData.usuario.fotoPerfil}")` : undefined
                                            }}
                                        >
                                            {!formData?.usuario?.fotoPerfil && <User className="w-7 h-7 text-zinc-500" />}
                                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Camera className="w-4 h-4 text-emerald-400" />
                                            </div>
                                        </div>
                                        <div className="flex-1 space-y-0.5">
                                            <label className="text-xs font-bold text-zinc-200">{t('Foto de perfil', 'Profile photo')}</label>
                                            <p className="text-[11px] text-zinc-400">{t('Toca tu avatar para cambiar la foto', 'Tap your avatar to change photo')}</p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{t('Nombre', 'First name')}</label>
                                            <input
                                                type="text"
                                                name="nombre"
                                                value={formData?.usuario?.nombre || ''}
                                                onChange={handleChange}
                                                placeholder={t('Tu nombre', 'Your first name')}
                                                className="w-full px-3.5 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{t('Apellido', 'Last name')}</label>
                                            <input
                                                type="text"
                                                name="apellido"
                                                value={formData?.usuario?.apellido || ''}
                                                onChange={handleChange}
                                                placeholder={t('Tu apellido', 'Your last name')}
                                                className="w-full px-3.5 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{t('Apodo (Cómo te llaman)', 'Nickname')}</label>
                                            <input
                                                type="text"
                                                name="apodo"
                                                value={formData?.usuario?.apodo || ''}
                                                onChange={handleChange}
                                                placeholder={t('Ej: Charly, Tano...', 'E.g., Alex, Sam...')}
                                                className="w-full px-3.5 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{t('Dato de cobro', 'Payment handle')}</label>
                                            <input
                                                type="text"
                                                name="alias"
                                                value={formData?.usuario?.alias || ''}
                                                onChange={handleChange}
                                                placeholder={t('Alias, @usuario, cel, email o IBAN', 'Alias, @handle, phone, email or IBAN')}
                                                className="w-full px-3.5 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{t('Descripción / Banco o Billetera', 'Bank or Wallet')}</label>
                                        <input
                                            type="text"
                                            name="descripcion"
                                            value={formData?.usuario?.descripcion || ''}
                                            onChange={handleChange}
                                            placeholder={t('Ej: Banco Provincia, Mercado Pago, Venmo, Zelle...', 'E.g., Venmo, Zelle, Wise, bank...')}
                                            className="w-full px-3.5 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setIsEditandoPerfil(false)}
                                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-zinc-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer"
                                    >
                                        {t('✓ Guardar Perfil', '✓ Save Profile')}
                                    </button>
                                </div>

                            )}
                            <div className="pt-2 border-t border-zinc-800/70 space-y-3">
                                <button
                                    type="button"
                                    onClick={() => setMostrarSeguroEnPerfil((prev) => !prev)}
                                    className="w-full flex items-center justify-between px-3.5 py-2.5 bg-zinc-900 hover:bg-zinc-800/90 border border-zinc-800 rounded-xl text-left transition-all cursor-pointer"
                                >
                                    <div>
                                        <p className="text-xs font-bold text-amber-400">
                                            {t('Asistencia médica, contacto y pasaporte', 'Travel insurance, emergency contact & ID')}
                                        </p>
                                        <p className="text-[11px] text-zinc-400">
                                            {formData?.usuario?.asistencia?.aseguradora || formData?.usuario?.asistencia?.numeroPoliza
                                                ? `${formData.usuario.asistencia.aseguradora || t('Seguro', 'Insurance')} · ${formData.usuario.asistencia.numeroPoliza || t('Sin póliza', 'No policy')}`
                                                : t('Respaldo personal — Solo visible para vos', 'Personal backup — Only visible to you')}
                                        </p>
                                    </div>
                                    <span className="text-[11px] font-bold text-zinc-300">
                                        {mostrarSeguroEnPerfil ? t('Ocultar', 'Hide') : t('Configurar', 'Set up')}
                                    </span>
                                </button>

                                {mostrarSeguroEnPerfil && (
                                    <div className="space-y-3 p-3.5 bg-zinc-900/60 border border-zinc-800 rounded-2xl">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div className="space-y-1">
                                                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                                                    {t('Aseguradora', 'Insurer')}
                                                </label>
                                                <input
                                                    type="text"
                                                    name="aseguradora"
                                                    value={formData?.usuario?.asistencia?.aseguradora || ''}
                                                    onChange={handleAsistenciaChange}
                                                    placeholder={t('Ej: Assist Card', 'E.g., Travel Guard')}
                                                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                                />
                                            </div>

                                            <div className="space-y-1">
                                                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                                                    {t('Nro. de póliza / voucher', 'Policy / voucher #')}
                                                </label>
                                                <input
                                                    type="text"
                                                    name="numeroPoliza"
                                                    value={formData?.usuario?.asistencia?.numeroPoliza || ''}
                                                    onChange={handleAsistenciaChange}
                                                    placeholder="Ej: 123456789"
                                                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div className="space-y-1">
                                                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                                                    {t('Teléfono central 24 hs', '24/7 hotline')}
                                                </label>
                                                <input
                                                    type="tel"
                                                    name="telefono24hs"
                                                    value={formData?.usuario?.asistencia?.telefono24hs || ''}
                                                    onChange={handleAsistenciaChange}
                                                    placeholder={t('Ej: 123456789', 'E.g., 123456789')}
                                                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                                />
                                            </div>

                                            <div className="space-y-1">
                                                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                                                    {t('WhatsApp asistencia', 'Assistance WhatsApp')}
                                                </label>
                                                <input
                                                    type="tel"
                                                    name="whatsapp"
                                                    value={formData?.usuario?.asistencia?.whatsapp || ''}
                                                    onChange={handleAsistenciaChange}
                                                    placeholder={t('Con cód. país, ej: 5491155555555', 'With country code, e.g., 15551234567')}
                                                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div className="space-y-1 min-w-0">
                                                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-normal whitespace-nowrap truncate">
                                                    {t('Contacto Familiar de Emergencia', 'Emergency Contact')}
                                                </label>
                                                <input
                                                    type="text"
                                                    name="contactoEmergenciaNombre"
                                                    value={formData?.usuario?.asistencia?.contactoEmergenciaNombre || ''}
                                                    onChange={handleAsistenciaChange}
                                                    placeholder={t('Nombre del familiar', 'Emergency contact name')}
                                                    className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-emerald-500"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}
                                <div className="flex flex-col gap-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => fileInputComprobanteRef.current?.click()}
                                            disabled={subiendoFoto}
                                            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-amber-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                        >
                                            {formData?.usuario?.asistencia?.comprobanteUrl
                                                ? t('Cambiar comprobante', 'Change receipt')
                                                : t('Subir foto comprobante', 'Upload receipt photo')}
                                        </button>

                                        {srcComprobantePreview && (
                                            <button
                                                type="button"
                                                disabled={subiendoFoto}
                                                onClick={handleQuitarComprobante}
                                                className="px-3 py-2 bg-red-950/40 hover:bg-red-900/50 disabled:opacity-50 border border-red-500/30 text-red-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                            >
                                                {t('Quitar comprobante', 'Remove receipt')}
                                            </button>
                                        )}
                                    </div>

                                    {srcComprobantePreview && (
                                        <div className="flex items-center gap-3 p-2.5 bg-zinc-900/90 border border-amber-500/30 rounded-xl">
                                            <img
                                                src={srcComprobantePreview}
                                                alt="Miniatura comprobante de asistencia"
                                                onError={(e) => {
                                                    if (respaldoComprobante && e.currentTarget.src !== respaldoComprobante) {
                                                        e.currentTarget.src = respaldoComprobante;
                                                    }
                                                }}
                                                className="w-12 h-12 rounded-lg object-cover border border-zinc-700 bg-zinc-950 shrink-0"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[11px] font-bold text-amber-300 truncate">
                                                    {t('✓ Comprobante listo', '✓ Receipt ready')}
                                                </p>
                                                <p className="text-[10px] text-zinc-400 truncate">
                                                    {t('Guardado con respaldo local', 'Saved with local backup')}
                                                </p>
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => fileInputDocumentoRef.current?.click()}
                                            disabled={subiendoFoto}
                                            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-emerald-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                        >
                                            {formData?.usuario?.asistencia?.documentoUrl
                                                ? t('Cambiar pasaporte/DNI', 'Change passport/ID')
                                                : t('Subir foto pasaporte/DNI', 'Upload passport/ID photo')}
                                        </button>

                                        {srcDocumentoPreview && (
                                            <button
                                                type="button"
                                                disabled={subiendoFoto}
                                                onClick={handleQuitarDocumento}
                                                className="px-3 py-2 bg-red-950/40 hover:bg-red-900/50 disabled:opacity-50 border border-red-500/30 text-red-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                            >
                                                {t('Quitar pasaporte/DNI', 'Remove passport/ID')}
                                            </button>
                                        )}
                                    </div>

                                    {srcDocumentoPreview && (
                                        <div className="flex items-center gap-3 p-2.5 bg-zinc-900/90 border border-emerald-500/30 rounded-xl">
                                            <img
                                                src={srcDocumentoPreview}
                                                alt="Miniatura pasaporte o DNI"
                                                onError={(e) => {
                                                    if (respaldoDocumento && e.currentTarget.src !== respaldoDocumento) {
                                                        e.currentTarget.src = respaldoDocumento;
                                                    }
                                                }}
                                                className="w-12 h-12 rounded-lg object-cover border border-zinc-700 bg-zinc-950 shrink-0"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[11px] font-bold text-emerald-300 truncate">
                                                    {t('✓ Pasaporte / DNI listo', '✓ Passport / ID ready')}
                                                </p>
                                                <p className="text-[10px] text-zinc-400 truncate">
                                                    {t('Guardado con respaldo local', 'Saved with local backup')}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* BOTÓN GUARDAR PRINCIPAL */}
                        <div>
                            <button
                                type="submit"
                                disabled={subiendoFoto}
                                className="w-full py-4 bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-zinc-950 font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
                            >
                                <Check className="w-4 h-4 stroke-[3]" /> {t('Guardar Cambios y Continuar', 'Save Changes & Continue')}
                            </button>
                        </div>
                    </form>
                    {/* BLOQUE LICENCIA, CREAR GRUPO Y WHATSAPP */}
                    <div className="bg-zinc-950/50 border border-zinc-800/70 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-xs font-extrabold text-amber-400 uppercase tracking-widest">
                                    {modoSolo ? t('Modo Personal (Local)', 'Personal Mode (Local)') : t('Viaje Grupal Activo', 'Active Group Trip')}
                                </h3>
                                <p className="text-xs text-zinc-400 mt-0.5">
                                    {modoSolo
                                        ? t('Tus datos están en este dispositivo. Activá tu licencia para crear un grupo.', 'Your data stays on this device. Activate a license to create a group.')
                                        : `${t('Código de viaje', 'Trip code')}: ${viajeId}`}
                                </p>
                            </div>

                            {!modoSolo && (
                                <button
                                    type="button"
                                    onClick={salirDelViajeGrupal}
                                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold shrink-0 cursor-pointer"
                                >
                                    {t('Modo personal', 'Personal mode')}
                                </button>
                            )}

                            {modoSolo && gruposRecientes.length > 0 && (
                                <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                        {t('Tus viajes grupales recientes', 'Recent Group Trips')}
                                    </p>
                                    <div className="space-y-1.5">
                                        {gruposRecientes.map((grupo) => (
                                            <div
                                                key={grupo.id}
                                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold text-zinc-100 truncate">
                                                        {grupo.nombre}
                                                    </p>
                                                    <p className="text-[10px] text-zinc-500 truncate">
                                                        ID: {grupo.id}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => conectarAViajeGrupal(grupo.id)}
                                                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold cursor-pointer"
                                                >
                                                    {t('Volver a entrar', 'Rejoin')}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {!modoSolo && linkInvitacion && (
                            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                                <label className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                                    {t('Invitar integrantes al grupo', 'Invite members to the group')}
                                </label>
                                <input
                                    type="text"
                                    readOnly
                                    value={linkInvitacion}
                                    onFocus={(e) => e.target.select()}
                                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200"
                                />
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCopiarLink}
                                        className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold cursor-pointer"
                                    >
                                        {copiadoLink ? t('Link copiado', 'Link copied') : t('Copiar link', 'Copy link')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleCompartirWhatsApp}
                                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                                    >
                                        {t('Compartir por WhatsApp', 'Share on WhatsApp')}
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="border-t border-zinc-800/80 pt-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <label
                                    htmlFor="codigo-licencia-input"
                                    className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider"
                                >
                                    {t('Licencia de dispositivo:', 'Device license:')}
                                </label>
                            </div>

                            {!licenciaActiva?.codigo && (
                                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {/* Opción 1: Argentina (ARS) - Flujo con WhatsApp */}
                                    <div className={`p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl flex flex-col justify-between gap-2.5 ${esIngles ? 'order-2' : 'order-1'}`}>
                                        <div className="space-y-1">
                                            <p className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                                                t('Argentina (ARS)', 'Argentina (ARS)')
                                            </p>
                                            <p className="text-[11px] text-zinc-300 leading-snug">
                                                {t(
                                                    <>1. Aboná con Mercado Pago.<br />2. Enviá el comprobante por WhatsApp para recibir tu código.</>,
                                                    <>1. Pay with Mercado Pago (ARS).<br />2. Send receipt on WhatsApp to get your license code.</>
                                                )}
                                            </p>
                                        </div>
                                        <div className="flex flex-col gap-1.5">
                                            <a
                                                href={LINK_MERCADO_PAGO}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="w-full text-center px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors"
                                            >
                                                {t('1. Pagar con Mercado Pago', '1. Pay with Mercado Pago')}
                                            </a>
                                            <a
                                                href={`https://wa.me/${WHATSAPP_SOPORTE}?text=${encodeURIComponent(
                                                    t(
                                                        'Hola! Ya aboné la licencia para Viajando Siempre en Mercado Pago y te paso el comprobante para recibir mi código.',
                                                        'Hi! I already paid for the Viajando Siempre license via Mercado Pago and I am sending my receipt to get my code.'
                                                    )
                                                )}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="w-full text-center px-3 py-1.5 rounded-xl border border-zinc-700 hover:border-emerald-500/50 text-emerald-300 text-[11px] font-semibold transition-colors"
                                            >
                                                {t('2. Enviar comprobante por WhatsApp', '2. Send Receipt via WhatsApp')}
                                            </a>
                                        </div>
                                    </div>

                                    {/* Opción 2: Internacional (USD) - Automático con Gumroad */}
                                    <div className={`p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl flex flex-col justify-between gap-2.5 ${esIngles ? 'order-1' : 'order-2'}`}>
                                        <div className="space-y-1">
                                            <p className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                                                International (USD)
                                            </p>
                                            <p className="text-[11px] text-zinc-300 leading-snug">
                                                {t(
                                                    'Pagá con tarjeta, Apple Pay o PayPal. Recibís tu licencia al instante.',
                                                    'Pay with Card, Apple Pay or PayPal. Your license key is generated and sent automatically right after checkout.'
                                                )}
                                            </p>
                                        </div>
                                        <a
                                            href={LINK_GUMROAD_USD}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="w-full text-center px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition-colors"
                                        >
                                            {t('Comprar licencia ($5.99 USD) · Código al instante', 'Buy License ($5.99 USD) · Instant Key')}
                                        </a>
                                    </div>
                                </div>
                            )}

                            <form onSubmit={handleActivarLicencia} className="flex gap-2">
                                <input
                                    id="codigo-licencia-input"
                                    type="text"
                                    value={codigoLicencia}
                                    onChange={(e) => setCodigoLicencia(e.target.value.toUpperCase())}
                                    placeholder={t('Ej: VIAJE-2026-ABC', 'E.g., TRIP-2026-ABC')}
                                    className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white uppercase placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                                />
                                <button
                                    type="submit"
                                    disabled={cargandoLicencia}
                                    className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                                >
                                    {cargandoLicencia ? t('Validando...', 'Validating...') : t('Activar', 'Activate')}
                                </button>
                            </form>

                            {estadoLicencia && (
                                <p className={`text-xs ${estadoLicencia.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {estadoLicencia.mensaje}
                                </p>
                            )}
                        </div>

                        <div className="border-t border-zinc-800/80 pt-3 space-y-2">
                            <label
                                htmlFor="nombre-nuevo-grupo-input"
                                className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider"
                            >
                                {t('Crear nuevo viaje grupal', 'Create New Group Trip')}
                            </label>

                            <form onSubmit={handleCrearGrupo} className="flex gap-2">
                                <input
                                    id="nombre-nuevo-grupo-input"
                                    type="text"
                                    value={nombreNuevoGrupo}
                                    onChange={(e) => setNombreNuevoGrupo(e.target.value)}
                                    placeholder={t('Nombre del viaje grupal', 'Group trip name')}
                                    className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                                />
                                <button
                                    type="submit"
                                    disabled={creandoGrupo}
                                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold cursor-pointer"
                                >
                                    {creandoGrupo ? t('Creando...', 'Creating...') : t('Crear grupo', 'Create Group')}
                                </button>
                            </form>

                            {estadoGrupo && (
                                <p className={`text-xs ${estadoGrupo.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {estadoGrupo.mensaje}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* SECCIÓN 3: INTEGRANTES DEL GRUPO */}
                    <div className="bg-zinc-950/50 border border-zinc-800/70 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex items-center gap-2 pb-3 border-b border-zinc-800/60">
                            <Users className="w-4 h-4 text-amber-500" />
                            <h3 className="text-xs font-extrabold text-amber-400 uppercase tracking-widest">
                                {t('3. Integrantes del Viaje', '3. Group Members')} ({participantes.length})
                            </h3>
                        </div>

                        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl p-3.5 space-y-3">
                            <div className="flex items-center gap-3">
                                <div
                                    onClick={() => fileInputAmigoRef.current?.click()}
                                    className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden cursor-pointer relative group flex items-center justify-center shrink-0 bg-cover bg-center transition-all hover:border-amber-500"
                                    style={{
                                        backgroundImage: nuevoAmigo.fotoPerfil ? `url("${nuevoAmigo.fotoPerfil}")` : undefined
                                    }}
                                    title={t('Subir foto del integrante', 'Upload member photo')}
                                >
                                    {!nuevoAmigo.fotoPerfil && <Camera className="w-4 h-4 text-zinc-400" />}
                                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Camera className="w-3 h-3 text-amber-400" />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 flex-1">
                                    <input
                                        type="text"
                                        value={nuevoAmigo.nombre}
                                        onChange={(e) => setNuevoAmigo(prev => ({ ...prev, nombre: e.target.value }))}
                                        placeholder={t('Nombre *', 'First name *')}
                                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                    />
                                    <input
                                        type="text"
                                        value={nuevoAmigo.apellido}
                                        onChange={(e) => setNuevoAmigo(prev => ({ ...prev, apellido: e.target.value }))}
                                        placeholder={t('Apellido', 'Last name')}
                                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <input
                                        type="text"
                                        value={nuevoAmigo.apodo || ''}
                                        onChange={(e) => setNuevoAmigo(prev => ({ ...prev, apodo: e.target.value }))}
                                        placeholder={t('Apodo (Ej: Tano, Colo...)', 'Nickname (E.g., Sam, Alex...)')}
                                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                    />

                                    <input
                                        type="text"
                                        value={nuevoAmigo.alias || ''}
                                        onChange={(e) => setNuevoAmigo(prev => ({ ...prev, alias: e.target.value }))}
                                        placeholder={t('Dato de cobro (@usuario, alias, cel...)', 'Payment handle (@handle, alias, phone...)')}
                                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                    />
                                </div>

                                <input
                                    type="text"
                                    value={nuevoAmigo.descripcion || ''}
                                    onChange={(e) => setNuevoAmigo(prev => ({ ...prev, descripcion: e.target.value }))}
                                    placeholder={t('Descripción (Ej: Banco Provincia, MP, Venmo...)', 'Note (E.g., Venmo, Zelle, bank...)')}
                                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-amber-500"
                                />

                                <button
                                    type="button"
                                    onClick={handleSumarAmigo}
                                    disabled={subiendoFoto}
                                    className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-black text-xs uppercase rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                                >
                                    <UserPlus className="w-4 h-4" /> {t('Sumar', 'Add')}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                            {participantes.map((p, index) => {
                                const detallePago = [p.alias, p.descripcion].filter(Boolean).join(' · ');

                                return (
                                    <div key={p.id || index} className="flex items-center justify-between p-2.5 bg-zinc-900/60 border border-zinc-800 rounded-xl">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 overflow-hidden flex items-center justify-center text-[11px] font-bold text-amber-400 bg-cover bg-center shrink-0"
                                                style={{
                                                    backgroundImage: p.fotoPerfil ? `url("${p.fotoPerfil}")` : undefined
                                                }}
                                            >
                                                {!p.fotoPerfil && (p.nombre ? p.nombre.charAt(0).toUpperCase() : 'U')}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-zinc-200 truncate">
                                                    {p.nombre} {p.apellido || ''} {p.apodo ? `("${p.apodo}")` : ''}
                                                </p>
                                                {detallePago && (
                                                    <p className="text-[11px] text-zinc-400 truncate">
                                                        {detallePago}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* SECCIÓN 4: REINICIAR / NUEVO VIAJE */}
                    <div className="bg-red-950/20 border border-red-900/40 rounded-2xl p-4 sm:p-5 space-y-3">
                        <div className="flex items-center gap-2 pb-2 border-b border-red-900/30">
                            <RotateCcw className="w-4 h-4 text-red-400" />
                            <h3 className="text-xs font-extrabold text-red-400 uppercase tracking-widest">
                                {t('4. Reiniciar o Empezar Otro Viaje', '4. Reset or Start Another Trip')}
                            </h3>
                        </div>

                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {t(
                                'Limpia gastos, integrantes y datos de la póliza anterior para arrancar un nuevo viaje, conservando tu documento y contacto de emergencia si ya los cargaste.',
                                'Clears expenses, members, locations, and previous insurance details to start a new trip, while keeping your ID and emergency contact if already saved.'
                            )}
                        </p>

                        <input
                            type="text"
                            value={nombreNuevoViaje}
                            onChange={(e) => setNombreNuevoViaje(e.target.value)}
                            placeholder={t('Nombre del próximo viaje (opcional)', 'Next trip name (optional)')}
                            className="w-full px-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs font-medium focus:outline-none focus:border-red-500"
                        />

                        <button
                            type="button"
                            onClick={handleReiniciarClick}
                            disabled={subiendoFoto}
                            className="w-full py-3 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 border border-red-500/40 text-red-300 font-black text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <RotateCcw className="w-4 h-4" /> {t('Reiniciar Viaje Compartido', 'Reset Shared Trip')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ConfiguracionModal;