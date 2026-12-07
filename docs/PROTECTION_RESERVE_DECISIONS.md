# Protection Reserve 3/3 — decisiones pendientes

Estado: **BLOCKED / NOT IMPLEMENTED**. Este documento identifica decisiones que deben aprobar Seguridad/Custodia y los responsables de negocio. No define owners, importes ni política por inferencia y no constituye autorización de despliegue.

## Decisiones requeridas

| Tema | Información que falta | Decisión/aprobación requerida |
|---|---|---|
| Owners y responsabilidades | Identidades funcionales de los tres custodios, independencia, conflictos de interés, disponibilidad y quién puede proponer/ejecutar | Custodia define roles y segregación; Seguridad revisa independencia y amenaza de colusión |
| Alcance operativo | Activos, contratos permitidos, destinatarios, operaciones válidas, horarios y eventos que habilitan uso de la reserva | Negocio y Custodia aprueban alcance; Seguridad define controles técnicos |
| Límites | Máximo por operación, acumulado por periodo, límites de gas/valor, frecuencia, pausa y expiración | Aprobación explícita de propietario de riesgo; expresar unidades/periodos y tratamiento de tokens con decimales o valor variable |
| Relación con Treasury Safe 3/5 | Si la reserva es solo contingencia, si puede financiar Treasury, quién inicia el flujo, dirección del movimiento y prevención de dependencia circular | Custodia define flujo y autoridad; Seguridad revisa que no se eluda el quórum ni se duplique autoridad |
| Recuperación | Pérdida/compromiso de uno o más owners, disponibilidad de quorum, bloqueo temporal y evidencia de identidad | Procedimiento aprobado, responsables, tiempos, canales independientes y criterio de reanudación |
| Rotación | Alta/baja planificada, cambio de dispositivo, owner sospechoso, revocación de sesiones/firmas pendientes y cambio de threshold | Reglas, quorum durante transición y comprobación posterior on-chain aprobados |
| Emergencias | Criterios para activar, congelar, pausar o rescatar; autoridad, ventana temporal, límites y comunicación | Runbook firmado por Custodia/Seguridad, revisión legal si aplica y simulacro local reproducible |
| Guard y módulos | Guard requerido, módulos autorizados, fallback handler, monitoreo y mecanismo de recuperación si el Guard bloquea operaciones | Diseño revisado y pruebas de bloqueo/recuperación; no dejar el flujo sujeto a un único custodio |
| Evidencia y auditoría | Datos públicos registrables, retención, aprobadores, revisión independiente y respuesta ante anomalía | Política de evidencia sin secretos y procedimiento de revisión aprobado |
| Aceptación | Casos de prueba, riesgos residuales aceptados y autoridad que firma el cierre | Aprobación nominativa de Seguridad y Custodia antes de implementar |

## Relación actual conocida

El laboratorio documenta Treasury Safe 3/5; no se encontró una especificación aprobada de Reserve 3/3 en los documentos inspeccionados. No se infiere que ambos Safe deban tener owners distintos, compartir owners, tener permisos de transferencia entre sí o mantener activos específicos. La política off-chain actual no autentica su configuración y no sustituye Guard ni gobernanza on-chain.

## Criterios mínimos antes de implementar

1. Matriz aprobada de roles y owners (incluida independencia y sustitución).
2. Tabla de operaciones, contratos y destinatarios permitidos.
3. Límites cuantitativos completos y su periodo de cómputo.
4. Diagrama aprobado de flujo Reserve/Treasury y análisis de autoridad acumulada.
5. Runbooks de compromiso, pérdida, rotación, emergencia y recuperación.
6. Diseño de módulos/Guard y ruta de recuperación probada localmente.
7. Aprobación documentada de Seguridad y Custodia, con fecha y versión de requisitos.

Hasta cumplir todos los puntos: **BLOCKED**; no crear Safe, contratos, owners, claves ni tests que codifiquen decisiones supuestas.
