# Simulación de los correos (29/12/2026)

Recorrido completo de un cliente de prueba, sin mandar ningún correo real:

- La base de datos es la de este repositorio (`reuniones.sql`, `calendario.sql` y `clientes.sql`) corriendo en un PostgreSQL 16 local. El envío al script (pg_net) se reemplazó por un registro, para ver exactamente qué aviso sale y cuándo.
- Cada aviso se pasó al script de Google (`google-apps-script/Codigo.gs`) tal cual está, con Gmail y Calendar simulados: lo que figura abajo es lo que mandaría `MailApp`, con su remitente, destinatario y texto.
- Para que el recordatorio saliera en la prueba, el alta Esencial se hizo con un plazo de 20 horas en vez de 72.
- La cuenta que corre el script es la de Zima Black (zma.blk.design@gmail.com). El cliente de prueba usa blackroom.design@gmail.com.

No está probado acá: la entrega real de Gmail (y si cae en spam), los permisos de Google, el Supabase en línea ni Mercado Pago. Eso se prueba con los pasos de `google-apps-script/LEEME.md`, sección "Probar".

También se comprobó en la base: que desde la web no se pueden leer las tablas, que un correo mal escrito da `datos_invalidos`, que un tercer alta del mismo correo en el día da `ya_registrada`, que el portal exige sesión de Zima Black y que el recordatorio no se puede pedir sin el secreto.

## El cliente deja una consulta en el formulario de la landing

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Recibimos su consulta, PRUEBA Pablo

```
Hola, PRUEBA Pablo:

Recibimos su consulta por el sistema de turnos para PRUEBA Salón Simulación. Le respondemos dentro de las próximas 24 horas hábiles, por este correo o por WhatsApp.

Mientras tanto, puede probar cómo reserva un cliente:
https://zimablack.github.io/portfolio/turnos/demo/

Su consulta:
«Quiero saber si el sistema sirve para 3 sillones.»

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Nueva consulta: PRUEBA Salón Simulación · PRUEBA Pablo

```
Nombre: PRUEBA Pablo
Local: PRUEBA Salón Simulación
Correo: blackroom.design@gmail.com
WhatsApp: 261 000 0000
Vino de: mail-frio

Quiero saber si el sistema sirve para 3 sillones.

Respondé este correo para contestarle.
```


## El cliente reserva una reunión en /meetings/

- Calendar: evento creado "Reunión ZMA BLK · PRUEBA Pablo" con invitado blackroom.design@gmail.com (Google le manda la invitación)
**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Nueva reunión: PRUEBA Salón Simulación · miércoles 30 de diciembre a las 10:00 h

```
Nombre: PRUEBA Pablo
Negocio: PRUEBA Salón Simulación
Correo: blackroom.design@gmail.com
WhatsApp: 261 000 0000

Busca: Turnos

Reservada desde zimablack.github.io/meetings

Meet: https://meet.google.com/xxx-prueba-xxx
Calendario: https://calendar.google.com/(evento de prueba)

```

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Reunión confirmada · miércoles 30 de diciembre a las 10:00 h

```
Hola, PRUEBA Pablo:

Su reunión quedó confirmada para el miércoles 30 de diciembre a las 10:00 h (hora de Mendoza, Argentina).
Enlace de la videollamada: https://meet.google.com/xxx-prueba-xxx
También le llega la invitación del calendario.

Si necesita cambiarla o tiene alguna pregunta, responda este correo o escríbanos por WhatsApp al 261 471-2481.

Pablo
ZMA BLK
```


## El cliente completa el alta en la página de gracias (plan estilo, 12 meses, paga efectivo)

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Bienvenido a Turnos, PRUEBA Salón Simulación: próximos pasos

```
Hola, PRUEBA Pablo:

Su suscripción al plan Estilo por 12 meses quedó registrada. Gracias por sumarse.

Para dejar su página de turnos funcionando faltan dos pasos:

1. Pagar la puesta en marcha: $250.000, como uno de los primeros 10 clientes. Eligió pagarla en efectivo (Pago Fácil o Rapipago). El plazo es hasta el domingo 3 de enero a las 19:37 h.
En este link elige pagar en efectivo y le da el cupón para Pago Fácil o Rapipago:
https://mpago.la/2kpsPoD

2. Enviarnos el material de su salón. Le llega en un correo aparte, con la lista.

Su plan incluye las funciones premium. Las activamos junto con su página.

Cualquier duda, responda este correo o escríbanos por WhatsApp al 261 471-2481.

Pablo
ZMA BLK
```

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Material para armar la página de PRUEBA Salón Simulación

```
Hola, PRUEBA Pablo:

Para armar su página con la estética del salón necesitamos:

- Logo: un link a la imagen en buena calidad (Google Drive, Dropbox o el que use), en PNG con fondo transparente o en PDF si lo tiene.
- Colores: los de su marca, o una foto o su Instagram para tomarlos de ahí.
- Servicios: nombre, duración y precio de cada uno.
- Horarios: días y franjas en que toman turnos.
- Equipo: nombre de cada profesional y qué servicios hace.
- Tipografía: si su marca usa una en particular, el nombre o el archivo.
- Fotos: del salón y del equipo, en una carpeta compartida.
- Promociones: las que quiera mostrar al empezar (las redactamos nosotros).

Puede responder este correo con los links o mandarlos por WhatsApp al 261 471-2481. Con el material completo y la puesta en marcha paga, su página queda lista en 5 días hábiles.

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Nueva alta: PRUEBA Salón Simulación · Estilo 12 meses

```
Salón: PRUEBA Salón Simulación
Nombre: PRUEBA Pablo
Correo: blackroom.design@gmail.com
WhatsApp: 261 000 0000
Plan: Estilo · 12 meses · premium sí
Puesta en marcha: en efectivo (Pago Fácil o Rapipago), vence el domingo 3 de enero a las 19:37 h

Se le mandó la bienvenida y el pedido de material.
Puesta en marcha pendiente: vence el domingo 3 de enero a las 19:37 h.
Cuando la cobres, marcala como pagada en el portal.
```


## El cliente completa el alta en la página de gracias (plan esencial, 6 meses, paga cuotas)

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Bienvenido a Turnos, PRUEBA Barbería Esencial: próximos pasos

```
Hola, PRUEBA Pablo:

Su suscripción al plan Esencial por 6 meses quedó registrada. Gracias por sumarse.

Para dejar su página de turnos funcionando faltan dos pasos:

1. Pagar la puesta en marcha: $250.000, como uno de los primeros 10 clientes. Eligió pagarla en cuotas con tarjeta. El plazo es hasta el miércoles 30 de diciembre a las 15:37 h.
En este link elige la tarjeta y la cantidad de cuotas:
https://mpago.la/2kpsPoD

2. Enviarnos el material de su salón. Le llega en un correo aparte, con la lista.

Su plan no incluye las funciones premium. Si más adelante las quiere, puede pasar a Estilo o Full.

Cualquier duda, responda este correo o escríbanos por WhatsApp al 261 471-2481.

Pablo
ZMA BLK
```

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Material para armar la página de PRUEBA Barbería Esencial

```
Hola, PRUEBA Pablo:

Para armar su página con la estética del salón necesitamos:

- Logo: un link a la imagen en buena calidad (Google Drive, Dropbox o el que use), en PNG con fondo transparente o en PDF si lo tiene.
- Colores: los de su marca, o una foto o su Instagram para tomarlos de ahí.
- Servicios: nombre, duración y precio de cada uno.
- Horarios: días y franjas en que toman turnos.
- Equipo: nombre de cada profesional y qué servicios hace.

Puede responder este correo con los links o mandarlos por WhatsApp al 261 471-2481. Con el material completo y la puesta en marcha paga, su página queda lista en 5 días hábiles.

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Nueva alta: PRUEBA Barbería Esencial · Esencial 6 meses

```
Salón: PRUEBA Barbería Esencial
Nombre: PRUEBA Pablo
Correo: blackroom.design@gmail.com
Plan: Esencial · 6 meses · premium no
Puesta en marcha: en cuotas con tarjeta, vence el miércoles 30 de diciembre a las 15:37 h

Se le mandó la bienvenida y el pedido de material.
Puesta en marcha pendiente: vence el miércoles 30 de diciembre a las 15:37 h.
Cuando la cobres, marcala como pagada en el portal.
```


## Marcás la puesta en marcha como pagada en el portal (plan estilo, 12 meses, paga efectivo)

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Recibimos su pago, PRUEBA Salón Simulación

```
Hola, PRUEBA Pablo:

Recibimos el pago de la puesta en marcha. Ya empezamos a armar su página.

Si todavía no nos mandó el material (logo, colores, servicios, horarios y equipo), responda este correo con los links. Cuando esté todo, la página queda lista en 5 días hábiles y le avisamos para que la revise.

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Puesta en marcha paga: PRUEBA Salón Simulación

```
Salón: PRUEBA Salón Simulación
Nombre: PRUEBA Pablo
Correo: blackroom.design@gmail.com
WhatsApp: 261 000 0000
Plan: Estilo · 12 meses · premium sí
Puesta en marcha: en efectivo (Pago Fácil o Rapipago)

Plan Estilo. Cuando la página esté lista, marcala como activa en el portal con su link.
```


## Marcás el salón como activo en el portal (plan estilo, 12 meses, paga efectivo)

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** La página de turnos de PRUEBA Salón Simulación está lista

```
Hola, PRUEBA Pablo:

Su página de turnos ya está funcionando:
https://zimablack.github.io/turnos/prueba-salon-simulacion/

Funciones activadas en su plan Estilo:
- Todo lo del plan Esencial
- Paleta de colores y tipografía de su marca
- Fotos del salón y del equipo
- Textos y promociones iniciales redactados

Funciones premium: activadas.

Para que sus clientes reserven solos, comparta el link en su Instagram y en sus respuestas de WhatsApp. El acceso al panel del salón se lo pasamos por WhatsApp.

El abono mensual de $70.000 se cobra por Mercado Pago, en la suscripción que ya hizo.

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Activado: PRUEBA Salón Simulación · Estilo · premium sí

```
Salón: PRUEBA Salón Simulación
Nombre: PRUEBA Pablo
Correo: blackroom.design@gmail.com
WhatsApp: 261 000 0000
Plan: Estilo · 12 meses · premium sí
Puesta en marcha: en efectivo (Pago Fácil o Rapipago)
Página: https://zimablack.github.io/turnos/prueba-salon-simulacion/
```


## Supabase manda dos veces el mismo aviso de consulta

No sale ningún correo.

## Alguien manda un aviso falso al script, sin el secreto

Respuesta del script: `no`

No sale ningún correo.

## Revisión de pagos de cada hora, vuelta 1

**De:** ZMA BLK (cuenta que corre el script)  
**Para:** blackroom.design@gmail.com  
**Asunto:** Recordatorio: puesta en marcha de PRUEBA Barbería Esencial

```
Hola, PRUEBA Pablo:

Le recordamos que el plazo para pagar la puesta en marcha de $250.000 vence el miércoles 30 de diciembre a las 15:37 h. Con ese pago reservamos su lugar entre los primeros 10 clientes y empezamos a armar su página.

En este link elige la tarjeta y la cantidad de cuotas:
https://mpago.la/2kpsPoD

Si ya la pagó, responda este correo con el comprobante y lo dejamos registrado.

Pablo
ZMA BLK
```

**De:** Avisos ZMA BLK (cuenta que corre el script)  
**Para:** zma.blk.design@gmail.com  
**Responder a:** blackroom.design@gmail.com  
**Asunto:** Puesta en marcha sin pagar: PRUEBA Barbería Esencial, vence miércoles 30 de diciembre a las 15:37 h

```
Salón: PRUEBA Barbería Esencial
Nombre: PRUEBA Pablo
Correo: blackroom.design@gmail.com
Plan: Esencial · 6 meses · premium no
Puesta en marcha: en cuotas con tarjeta, vence el miércoles 30 de diciembre a las 15:37 h

Se le mandó el recordatorio.
```

- Recordatorios enviados: 1

## Revisión de pagos de cada hora, vuelta 2

- Recordatorios enviados: 0
