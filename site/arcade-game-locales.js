// A game page is offered in a language only when its guide and catalogue copy
// have been translated, as well as the shared buttons. In-game text is separate.
export const GAME_PAGE_TRANSLATIONS = {
  curveball: {
    es: {
      blurb: 'Un gesto para superar la barrera con efecto. El portero tiene otros planes',
      about: 'Dibuja el tiro desde el balón. Tu gesto marca la dirección, la potencia y el efecto; después, la barrera salta y el portero intenta estropearlo todo. Los treinta desafíos añaden viento, barreras móviles y ángulos difíciles. Consigue estrellas o prueba Muerte súbita: un solo fallo y se acaba la partida.',
      content: 'Tiros libres de fútbol en un estadio iluminado, con jugadores de dibujos animados. Nadie se hace daño: el portero se lanza y la barrera salta. Hay un breve destello al chutar y cuando el balón golpea un poste, al portero, la barrera o la red. En las gradas se ven pequeños flashes de cámara durante toda la partida, y muchos más después de un gol.',
      tips: 'Dale efecto al final de la trayectoria hacia la esquina más lejana. Antes de apuntar a los blancos pequeños, prueba cómo cambia la potencia al deslizar más deprisa.',
      controls: [
        ['Desliza hacia arriba desde el balón', 'chutar: dirección = puntería, longitud = altura, velocidad = potencia'],
        ['Traza una curva', 'dar efecto al balón'], ['Toca', 'pasar al siguiente balón'],
        ['R', 'reintentar'], ['Esc / P', 'pausar'], ['M', 'activar o silenciar el sonido'],
        ['Intro / Espacio', 'continuar desde los resultados'], ['Pantalla táctil', 'deslizar con el pulgar'],
      ],
      tags: { Sport: 'Deportes', football: 'Fútbol', 'free kick': 'Tiro libre', swipe: 'Deslizar', curl: 'Efecto', '3d': '3D', 'one touch': 'Un toque', mobile: 'Móvil' },
      guide: `<h2>Cómo jugar</h2>
<p>CURVEBALL es un juego de tiros libres en un estadio 3D iluminado. Chutas con un solo gesto: <b>desliza hacia arriba desde el balón</b> con el dedo o el ratón. Ese gesto determina todo el tiro.</p>
<ul>
<li><b>La dirección</b> apunta a izquierda o derecha. Inclinar el gesto unos 20 grados respecto a la vertical basta para llegar a un poste.</li>
<li><b>La longitud</b> marca la altura. Un gesto corto manda el balón raso; uno de aproximadamente la mitad del lado corto de la pantalla lo acerca al larguero. Los gestos más largos se suavizan hacia la escuadra para que el balón no se vaya a las gradas.</li>
<li><b>La velocidad</b> marca la potencia: de 16 a 34 metros por segundo, aproximadamente de 58 a 122 km/h. Un gesto suave eleva el balón por encima de la barrera. Uno rápido lo convierte en un misil.</li>
<li><b>La curva</b> añade efecto. Dibuja un arco hacia un lado para que el balón salga en esa dirección y vuelva hacia dentro. Un gesto recto produce un tiro recto.</li>
</ul>
<p>Después del tiro aparece un resultado: GOAL (gol), SAVED (parada), BLOCKED (bloqueado), WIDE (fuera), OVER (por encima), WOODWORK (poste o larguero) o TOO SOFT (demasiado flojo). Poco después puedes tocar para pasar al siguiente balón. <kbd>R</kbd> reintenta; <kbd>Esc</kbd> o <kbd>P</kbd> pausa; <kbd>M</kbd> silencia; <kbd>Intro</kbd> o <kbd>Espacio</kbd> continúa desde los resultados. El botón de la nota musical, en el menú y durante la partida, activa o silencia el sonido.</p>
<h2>Consejos y estrategia</h2>
<ul>
<li><b>Por encima o por un lado.</b> Un gesto más lento eleva el balón sobre la barrera y lo hace caer bajo el larguero. Un gesto curvo permite rodear el extremo de la barrera.</li>
<li><b>Aléjate de las manos del portero.</b> Las esquinas son más difíciles de cubrir. Marcar por la escuadra da el bonus TOP BINS: 50 puntos extra.</li>
<li><b>El portero no anticipa el efecto ni el viento.</b> Un balón que cambia de dirección al final puede sorprender incluso a un buen portero.</li>
<li><b>Compensa el viento.</b> A partir del desafío 16 aparece una flecha de viento en el centro del marcador. Apunta inicialmente hacia el lado contrario al que sopla.</li>
<li><b>Espera el hueco.</b> Desde el desafío 21, algunas barreras se desplazan de lado a lado. Espera al hueco que quieres antes de chutar.</li>
<li><b>Pasa por debajo del salto.</b> La barrera salta cuando chutas. Un tiro raso puede pasar por debajo y conseguir UNDER THE WALL: 100 puntos extra.</li>
</ul>
<h2>Qué incluye</h2>
<p><b>Treinta desafíos</b>, de tres a cinco balones cada uno. Se desbloquean en orden: una estrella abre el siguiente. Los desafíos 1 a 5 enseñan el gesto con aros de bonus, un portero fácil y efecto. Del 6 al 10 aparece la barrera. Del 11 al 15, el balón se coloca más abierto y los blancos se reducen. Del 16 al 20 se añade viento. Del 21 al 25 hay barreras móviles y un portero que se mueve sobre la línea. Del 26 al 30 llegan las finales. El último desafío, The Final, combina una barrera móvil de seis jugadores, el mejor portero, viento y cinco balones.</p>
<p>Cada desafío tiene <b>tres estrellas</b> por alcanzar determinadas puntuaciones: noventa estrellas en total. La primera siempre exige 100 puntos, así que un gol basta para superar cualquier desafío. Un gol vale 100 puntos. Un aro en la portería añade 150, 200 o 250. TOP BINS añade 50; CURLER, con al menos 1,8 metros de efecto, 50; ROCKET, a 30 metros por segundo o más, 25; OFF THE POST, al marcar tras tocar el poste, 50; y UNDER THE WALL, 100.</p>
<p><b>Muerte súbita</b> no tiene límite de duración, pero un fallo termina la partida. Cada gol aleja el siguiente balón y lo coloca más abierto, hasta 32 metros. La barrera crece y el portero mejora; después aparecen el viento y las barreras móviles. Cada tiro tiene un aro de bonus. Los goles consecutivos aumentan el multiplicador: x2 desde el cuarto, x3 desde el séptimo, y sigue subiendo cada tres goles.</p>
<h2>Preguntas</h2>
<h3>¿Por qué sigo golpeando la barrera?</h3>
<p>El tiro va demasiado bajo o demasiado rápido. Desliza más largo y más despacio para que el balón suba y luego caiga, o traza una curva para rodear un extremo.</p>
<h3>¿Cómo doy efecto al balón?</h3>
<p>Dibuja un arco en lugar de una línea recta. Si curvas el gesto hacia la derecha, el balón sale hacia ese lado y vuelve hacia dentro. La lectura de velocidad después del tiro también indica los metros de efecto conseguidos.</p>
<h3>¿Puedo jugar en el móvil?</h3>
<p>Sí. Desliza con el pulgar, con el móvil en vertical o en horizontal.</p>
<h3>¿Se guarda mi progreso?</h3>
<p>Sí, en este navegador: las estrellas y la mejor puntuación de cada desafío, tu récord en Muerte súbita y el estado del sonido. Si borras los datos del sitio en el navegador, también se borra la partida guardada.</p>`,
    },
  },
};

export const gamePageLanguages = slug => ['en', ...Object.keys(GAME_PAGE_TRANSLATIONS[slug] || {})];
export const gamePageLocale = (slug, requested) => gamePageLanguages(slug).includes(requested) ? requested : 'en';
