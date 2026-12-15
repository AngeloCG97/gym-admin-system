# Gimnasio — Glosario del dominio

Sistema administrativo del gimnasio **Xtreme Center** (Cairo, Siquirres): sus Clientes, pagos, Rutinas y horarios. Todas las fechas y horas son de Costa Rica (UTC-6) y todos los montos son en colones (₡).

## Términos

**Gimnasio**
El único negocio que atiende una instalación del sistema. Todo lo registrado (Clientes, pagos, Rutinas, horarios) pertenece a él; no existe el concepto de varios gimnasios ni de sedes dentro de una instalación.
_Evitar_: sede, sucursal, tenant.

**Perfil público**
Página del Gimnasio que cualquiera puede abrir sin iniciar sesión: contacto (WhatsApp y dirección), Horario de atención, Clases de la semana, próximos Horarios especiales y el precio de cada Modalidad. No muestra nada de los Clientes. El Administrador comparte su enlace con la opción Compartir.

**Administrador**
Persona del Gimnasio que inicia sesión con nombre de usuario y contraseña para gestionar todo: Clientes, Modalidades, Pagos, Rutinas y horarios. Por ahora hay uno solo, creado al instalar el sistema. Si además entrena en el Gimnasio, tiene una cuenta de Cliente aparte.
_Evitar_: admin (en la interfaz), staff, empleado, dueño.

**Cliente**
Persona que entrena en el Gimnasio. La registra un Administrador con su nombre, teléfono y, opcionalmente, cédula, fecha de nacimiento, contacto de emergencia, notas (solo las ve el Administrador) y Modalidad habitual (se preselecciona al registrar sus Pagos). El teléfono es de Costa Rica (8 dígitos) y no se repite entre Clientes. Inicia sesión con ese teléfono y su contraseña, y solo ve lo suyo (su Estado de pago, sus Pagos, sus Rutinas, los horarios). No hay Clientes inactivos ni bajas: quien deja de venir queda Vencido, conserva su historial y puede seguir iniciando sesión. Un Cliente solo se puede borrar si no tiene Pagos (para corregir un registro hecho por error).
_Evitar_: socio, miembro, usuario, alumno.

**Contraseña temporal**
Contraseña que genera el sistema cuando un Administrador crea un Cliente o le restablece el acceso. El Administrador se la entrega al Cliente, que está obligado a cambiarla por una propia la primera vez que entra con ella. Si el Cliente olvida su contraseña, la recupera pidiéndole al Administrador que **restablezca su acceso**, lo que genera una nueva Contraseña temporal; no hay recuperación por cuenta propia.

**Modalidad**
Forma de pago que define el administrador: nombre (p. ej. Mensual, Quincenal, Semanal, Diario), cantidad de días que cubre y precio. Los días son corridos: cuentan sábados, domingos y feriados. Mensual = 30 días, aunque el mes tenga 28 o 31. Nombre, días y precio se pueden editar.
_Evitar_: plan, membresía, paquete, tarifa.

**Pago**
Dinero que un Cliente entrega por una Modalidad. Guarda su Fecha de pago, la Modalidad, y una copia de los días y del monto al registrarlo, para que editar la Modalidad no cambie los Pagos ya hechos. El monto se llena con el precio de la Modalidad, pero el Administrador puede ajustarlo en ese Pago (descuento, promoción). Cada Pago extiende el Vencimiento del Cliente. El Administrador lo registra con "Registrar Pago" (desde la ficha del Cliente o desde el panel). El Cliente ve sus Pagos: Fecha de pago, Modalidad y monto. Un Pago no se edita: si se registró mal, se borra (el Vencimiento se recalcula con los Pagos que quedan) y se registra de nuevo.
_Evitar_: mensualidad (es solo un caso: el Pago de la Modalidad Mensual), abono, cuota.

**Ingreso del mes**
Suma de los montos de los Pagos cuya Fecha de pago cae en ese mes calendario: lo que entró a caja, aunque el Pago cubra días del mes siguiente. Se muestra con la cantidad de Pagos, el desglose por Modalidad y la comparación con el mes anterior.
_Evitar_: ganancia, utilidad (no se restan gastos), facturación.

**Fecha de pago**
Día en que el Cliente pagó, es decir, el día en que se registra el Pago.
_Evitar_: "fecha de pago" para referirse al Vencimiento.

**Vencimiento**
Primer día que el Cliente ya no tiene cubierto: el día en que debe volver a pagar. Es la fecha desde la que se cuenta el Pago más sus días (pagando el 10 de marzo una Mensual de 30 días, el Vencimiento es el 9 de abril). El nuevo Vencimiento se cuenta desde la fecha más tardía entre la Fecha de pago y el Vencimiento anterior, sumando los días del Pago:
- Si paga tarde o el mismo día, se cuenta desde la Fecha de pago: los días de atraso no se recuperan, pero tampoco se cobran.
- Si paga antes, se cuenta desde el Vencimiento anterior: no pierde los días que le quedaban.
- Primer Pago de un Cliente: se cuenta desde la Fecha de pago.
_Evitar_: fecha de pago, fecha de corte, próximo pago.

**Estado de pago**
Situación de un Cliente según su Vencimiento y la fecha de hoy:
- **Al día**: faltan más de 2 días para el Vencimiento.
- **Por vencer**: faltan 2 días o menos, incluido el mismo día del Vencimiento ("Vence hoy"). Es cuando se le notifica.
- **Vencido**: ya pasó el día del Vencimiento ("Vencido hace N días").
- **Sin pagos**: Cliente que nunca ha registrado un Pago.
_Evitar_: moroso, atrasado, inactivo (para el Estado de pago).

**Próximos Vencimientos**
Lista del panel del Administrador: Clientes cuyo Vencimiento cae en los próximos 7 días (hoy incluido), ordenados por Vencimiento. Es más amplia que el Estado Por vencer (2 días). Junto a ella, el panel muestra los **Vencidos recientes**: Vencidos hace 30 días o menos.

**Plantilla de rutina**
Rutina modelo que el Administrador crea una vez para reutilizarla (p. ej. "Hipertrofia principiante"). No pertenece a ningún Cliente. Editarla no cambia las Rutinas ya asignadas.
_Evitar_: rutina base, programa.

**Rutina**
Plan de entrenamiento de un Cliente concreto: nombre, objetivo o notas, y sus Días de rutina. Se crea desde cero o copiando una Plantilla de rutina, y luego se ajusta solo para ese Cliente. Un Cliente tiene como máximo **una Rutina activa**; al asignarle otra, la anterior queda como historial. El Cliente ve su Rutina activa y las 2 anteriores; el Administrador ve todo el historial.
_Evitar_: plan (choca con Modalidad), programa, entrenamiento.

**Día de rutina**
Sesión de entrenamiento dentro de una Rutina o Plantilla de rutina, en orden ("Día 1 – Pecho y tríceps"). No es un día de la semana: el Cliente hace el Día siguiente cuando le toca entrenar.
_Evitar_: sesión, día (a secas, cuando pueda confundirse con un día del calendario).

**Ejercicio**
Línea de un Día de rutina, en orden: nombre en texto libre, series, repeticiones, carga (texto libre, p. ej. "20 kg" o "barra sola"), descanso y notas. No hay catálogo de Ejercicios: cada uno se escribe dentro de su Día.

**Horario de atención**
Horas en que el Gimnasio está abierto cada día de la semana, con uno o más rangos por día (p. ej. lunes a viernes 5:00–12:00 y 14:00–21:00; domingo cerrado). Lo define el Administrador.
_Evitar_: horario (a secas: puede ser el de atención o el de Clases).

**Horario especial**
Excepción al Horario de atención para una fecha concreta, con un nombre (p. ej. "Feriado – Día de la Independencia", "Mantenimiento"). Ese día reemplaza al Horario de atención: el Gimnasio está cerrado o abre con otros rangos. Se registra fecha por fecha; los feriados no vienen precargados.
_Evitar_: feriado (como sinónimo: no todo Horario especial es feriado), excepción.

**Clase**
Actividad grupal que se repite cada semana en un día y horario fijos (p. ej. Cardio dance, lunes y miércoles 18:00–19:00). Tiene instructor (opcional) y descripción, y uno o más **Horarios de clase** (día de la semana, hora de inicio y de fin). Los Clientes ven el horario de Clases; no hay reservas ni cupos.
_Evitar_: sesión, evento.

**Clase cancelada**
Una fecha concreta en la que una Clase no se da. Ocurre de dos formas:
- **Automática**: ese día hay un Horario especial y la Clase queda fuera de sus rangos, o el Gimnasio está cerrado. Muestra el nombre del Horario especial como motivo.
- **Manual**: el Administrador cancela esa fecha de la Clase, con un motivo opcional (p. ej. "Instructora enferma").
Una Clase no se reprograma por un solo día: o se da en su horario, o se cancela.
_Evitar_: suspendida, reprogramada.

**Notificación**
Aviso que el sistema envía a un Cliente como notificación push en los dispositivos donde la activó, y que además queda en su historial dentro de la app. Cada Notificación se envía una sola vez. Tipos:
- **Por vencer**: 2 días antes del Vencimiento, a las 8:00.
- **Vence hoy**: el día del Vencimiento, a las 8:00.
- **Horario especial**: el día anterior, a las 18:00, a todos los Clientes.
- **Clase cancelada**: el día anterior, a las 18:00, a todos los Clientes.
Si un Horario especial o una Clase cancelada se registra después de esas 18:00 (la noche anterior o el mismo día), su Notificación sale en el momento.
No hay Notificaciones para Vencidos ni para Administradores.
_Evitar_: alerta, recordatorio, mensaje.
