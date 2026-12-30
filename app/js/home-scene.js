/* Islamic TV OS · Cairo rooftops: a drawn background for Home and the Masjid board, chosen in Settings.
   Its colours follow the day's real prayer times. No timers, no clock and no DOM here: app.js asks once a minute
   and repaints only when the picture changes (about 45 times a day). */
(function (root) {
  'use strict';

  // Each key is a minute of the picture's own day; slotAt() below maps the real prayer times onto it.
  // Five sky stops, pale light, ridge, distant roofs, middle roofs, stone, front, rim.
  var deep = ['071024','102342','1b3c62','335c7c','629099','a9dfff',
              '41637c','2b4864','1c334e','12243d','09162b','46647d'];
  var pearl = ['191d42','48466f','725e85','cf8796','fbb69a','ffbc9f',
               'a87888','735b78','493f63','2c2a4b','151b35','a98187'];
  var blush = ['2f365e','63577e','8b5870','fcab83','ffe49d','ffbc74',
               'c58b83','946e79','5f4e68','39354e','221f39','dea284'];
  var morning = ['17446b','356893','4a7598','a5c5ce','ffe1ae','ffdf98',
                 'be9b89','947e7f','66647a','45465e','232d45','eec79e'];
  var day = ['11496f','25668e','397699','99cdd1','f4e3bf','e5ffff',
             'b2b1a3','879494','596e7c','344b60','192f45','e7c293'];
  var ochre = ['273255','495979','865f6a','f5af72','ffe4a2','ffe19b',
               'c78b6a','956466','674453','413044','241e36','ffc078'];
  var copper = ['1b1b3e','483459','89506b','ee805e','ffcb80','ffb54f',
                'bd695c','8e505b','5c364d','352339','1b182b','ffad67'];
  var blue = ['0e1534','223460','504978','995977','f0976e','ff9859',
              '815772','583f62','352d52','1c203d','0e142b','bb7880'];

  //             minute  colours  sun Y  sun %  crescent %  lights %  haze %
  var keys = [
    [   0, deep,     620,   0, 100, 100,  8],
    [ 195, deep,     620,   0, 100, 100,  8],
    [ 285, pearl,    620,   0,  75,  75, 35],
    [ 330, blush,    570,  85,   0,  30, 55],
    [ 405, morning,  370,  95,   0,   0, 36],
    [ 570, day,      161,  86,   0,   0, 22],
    [ 870, day,      161,  86,   0,   0, 22],
    [ 990, ochre,    307,  98,   0,   0, 34],
    [1065, copper,   470, 100,   0,  48, 70],
    [1125, blue,     638,   0,  33,  89, 46],
    [1200, deep,     620,   0, 100, 100,  8],
    [1440, deep,     620,   0, 100, 100,  8]
  ];
  function colour(a, b, t) {
    var out = '#';
    for (var c = 0; c < 6; c += 2) {
      var l = parseInt(a.substr(c, 2), 16), r = parseInt(b.substr(c, 2), 16);
      out += ('0' + Math.round(l + (r - l) * t).toString(16)).slice(-2);
    }
    return out;
  }
  function sample(m) {
    var i = 1;
    while (m > keys[i][0]) i++;
    var a = keys[i - 1], b = keys[i], t = (m - a[0]) / (b[0] - a[0]);
    function blend(index) { return Math.round(a[index] + (b[index] - a[index]) * t); }
    return {
      p: a[1].map(function (hex, j) { return colour(hex, b[1][j], t); }),
      y: blend(2), sun: blend(3), moon: blend(4), lamp: blend(5), haze: blend(6)
    };
  }

  function path(fill, d, opacity) {
    return '<path fill="' + fill + '"' + (opacity == null ? '' : ' opacity="' + opacity + '"') +
      ' d="' + d + '"/>';
  }
  function dot(x, y, r, fill, opacity) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill +
      '" opacity="' + opacity + '"/>';
  }
  function wash(id, shade) {
    return '<radialGradient id="' + id + '"><stop stop-color="' + shade +
      '" offset="0"/><stop stop-color="' + shade + '" offset=".32" stop-opacity=".68"/>' +
      '<stop stop-color="' + shade + '" offset=".75" stop-opacity=".1"/>' +
      '<stop stop-color="' + shade + '" offset="1" stop-opacity="0"/></radialGradient>';
  }
  function sky(id, s) {
    var p = s.p, stops = [0, .38, .545, .665, .75];
    var art = '<defs><linearGradient id="' + id + 'air" x2="0" y2="1">';
    for (var i = 0; i < stops.length; i++) {
      art += '<stop offset="' + stops[i] + '" stop-color="' + p[i] + '"/>';
    }
    // Only sky behind the board's clock: x 540-1230, y 70-436.
    art += '</linearGradient>' + wash(id + 'light', p[5]) +
      '<linearGradient id="' + id + 'wall" x2="0" y2="1"><stop offset="0" stop-color="' + p[8] +
      '" stop-opacity=".26"/><stop offset="1" stop-color="' + p[8] + '" stop-opacity="0"/></linearGradient></defs>' +
      '<rect width="1440" height="810" fill="url(#' + id + 'air)"/>' +
      dot(242, s.y + 44, 295, 'url(#' + id + 'light)', s.haze / 100);

    if (s.moon) {
      art += path('#f4edcc', 'M63 245h3v3h-3ZM92 85h3v3h-3ZM255 127h4v4h-4ZM308 51h2v2h-2Z' +
        'M242 283h2v2h-2ZM428 327h3v3h-3ZM494 80h3v3h-3ZM359 263h2v2h-2Z' +
        'M1285 223h3v3h-3ZM1357 113h3v3h-3ZM1408 320h2v2h-2Z' +
        'M307 193l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM1340 284l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z', Math.round(s.moon * .65) / 100);
      art += dot(406, 176, 128, 'url(#' + id + 'light)', Math.round(s.moon * .21) / 100) +
        path('#fff1ce', 'M390 138A41 41 0 1 0 437 203A41 41 0 0 1 390 138Z', s.moon / 100);
    }
    if (s.sun) {
      art += dot(461, s.y, 78, 'url(#' + id + 'light)', Math.round(s.sun * .77) / 100) +
        dot(461, s.y, 44, '#fff5ce', s.sun / 100);
    }
    art += path('#fff0cf', 'M0 382Q57 378 105 384L0 390ZM221 337Q299 327 334 335L456 338L226 342Z' +
      'M459 516Q559 495 680 506L811 509L568 514ZM720 539L921 530L1050 537Z' +
      'M1138 478L1301 462L1440 459V466ZM1203 490L1440 477V482Z', s.moon > 60 ? .07 : .19);
    if (s.moon < 60) {
      art += path(p[9], 'M301 263Q314 262 320 272Q323 263 337 260Q325 266 320 278Q312 268 301 263Z' +
        'M349 242Q358 242 363 248Q367 241 376 241Q368 245 363 253Q358 246 349 242Z', .78);
    }
    return art;
  }

  // The stepped ridge, the distant quarter and the nearer right-hand roofs.
  function quarter(p) {
    return path(p[6], 'M0 530L86 546L250 528L354 579L506 565L559 575L643 570L747 594L832 577L921 575' +
      'L1008 564L1064 536L1100 541L1146 524L1216 520L1244 506L1298 509L1344 493L1440 484V810H0Z') +
      path(p[7], 'M0 512H52V529H77V565H191V590H350V574H460V561H489V598H533V581H549V574H563V585H577V606H610' +
        'V594H675V615H716V601H730V591H763V600H802V580H831V601H869V574H882V545H878V541H883V524L886 503L890 524V541H895V545H891V574H908' +
        'V558Q908 537 931 530Q953 538 953 558H970V584H1012V560H1027V551H1042V558H1065V575H1102V536H1128V522H1150V535H1181V561' +
        'H1243V517H1298V543H1342V510H1383V486H1400V501H1440V810H0Z') +
      path(p[8], 'M0 554H91V597H124V626H400V604H437V631H482V617H526V603H541V613H564V639H610V625H649V646H700V636H728V627H761V648' +
        'H827V610H853V604H863V612H905V630H952V603H989V581H1028V607H1084V588H1075L1090 572H1103V588H1138V567H1197V600H1258V578H1341V539H1440V810H0Z') +
      path(p[9], 'M994 666V633H1035V620H1079V646H1120V606H1145V577H1153V558Q1151 518 1200 498V482H1203V498Q1251 516 1249 558V577' +
        'H1256V593H1284V490L1275 477V470H1285V426L1279 416V410H1288V395L1296 333L1305 395V410H1314V416L1308 426V470H1318V477L1309 490V590' +
        'H1332V566H1362V541H1397V559H1440V810H994Z') +
      path(p[11], 'M1153 558Q1151 518 1200 498Q1166 520 1165 558ZM1146 583H1255V586H1146Z' +
        'M1285 490H1292V589H1285ZM1285 470H1291V428H1285ZM1276 471H1316V474H1276ZM1280 411H1313V414H1280Z', .52);
  }

  // A Cairene stone minaret with two galleries, a pierced lantern and a bulb finial.
  function monument(p) {
    return path(p[9], 'M0 624H22V556H16V548H52V537H73V548H106V556H101V586H129V445L135 430V384L124 369H118V354H132V337H138V294L129 282H125V272H143V243H136V237H144' +
      'Q138 226 149 213L156 203V192Q150 187 156 182V163H159V182Q165 187 159 192V203L166 213Q177 226 171 237H179V243H172V272H190V282H186L177 294V337H183V354H197V369H191' +
      'L180 384V430L186 445V579H230V524H224V516H233C230 461 267 428 315 405V392Q307 385 315 380V361H318V380Q326 385 318 392V405C366 428 403 461 400 516H409V524H403V578' +
      'H421V568H429V578H442V568H450V578H463V568H471V578H484V568H492V578H504V810H0Z') +
      path(p[11], 'M156 163H159V203H156ZM158 205Q175 226 170 236H162Q165 222 158 205ZM166 243H172V272H166ZM165 294H177V337H165ZM167 384H180V430H167ZM167 446H186V591H167Z' +
        'M126 273H189V277H126ZM119 355H196V359H119ZM124 366H191V369H124ZM136 401H180V405H136ZM130 445H186V449H130Z' +
        'M317 405C366 428 403 461 400 516H376Q376 443 317 405ZM373 524H403V578H373ZM225 517H408V520H225ZM207 580H505V584H207Z', .6) +
      path(p[11], 'M317 407Q359 445 358 515H352Q354 447 317 407ZM317 407Q333 451 331 515H327Q330 448 317 407ZM310 411Q283 453 283 515H278Q279 450 310 411Z' +
        'M142 313H173V317H142ZM133 343H182V347H133ZM132 456H184V460H132ZM132 470H184V474H132Z', .33) +
      path(p[10], 'M135 579V510Q135 492 147 486Q159 492 159 510V579ZM214 635V613Q214 599 230 593Q246 599 246 613V635Z' +
        'M259 680V613Q259 599 275 593Q291 599 291 613V680ZM304 690V613Q304 599 320 593Q336 599 336 613V690Z' +
        'M349 690V613Q349 599 365 593Q381 599 381 613V690ZM394 680V613Q394 599 410 593Q426 599 426 613V680Z' +
        'M439 670V613Q439 599 455 593Q471 599 471 613V670Z', .78);
  }

  function roofs(id, p, lights) {
    var out = path(p[10], 'M0 613H68V637H127V650H206V624H222V618H246V627H264V659H321V683H390V660H435V646H464V661H522V650H553V655H581V710' +
      'H633V687H680V661H713V677H735V693H815V665H864V653H897V664H930V685H980V669H1017V660H1048V672H1090V648H1148V635H1177V648H1220V626H1266V657H1327V608' +
      'H1350V576L1392 591V608H1440V810H0Z') +
      path('url(#' + id + 'wall)', 'M68 637h34V781H68ZM246 627h18V781H246ZM522 650h31V781H522Z' +
        'M680 661h20V781H680ZM815 665h32V781H815ZM1090 648h22V781H1090ZM1327 608h28V781H1327Z') +
      path(p[8], 'M3 619H67V623H3ZM129 656H202V660H129ZM400 668H517V671H400ZM825 672H929V676H825ZM1222 633H1263V637H1222Z' +
        'M1331 614H1438V619H1331ZM1352 580L1388 593V602H1352Z', .58);
    // Dark lancet windows become warm gradually, including the first dim sample.
    out += path(colour(p[10].slice(1), 'ffd996', lights / 100),
        'M148 269V254L152 249L155 254V269ZM160 269V254L164 249L167 254V269ZM137 362H178V365H137ZM144 323L148 319L152 323V334H144ZM163 323L167 319L171 323V334H163Z' +
        'M255 563V542L260 537L265 542V563ZM289 563V542L294 537L299 542V563ZM323 563V542L328 537L333 542V563ZM357 563V542L362 537L367 542V563Z' +
        'M1290 438H1296V460H1290ZM1277 473H1316V476H1277ZM1170 569H1177V581H1170ZM1199 569H1206V581H1199ZM1228 569H1235V581H1228Z');
    if (lights) {
      out += path('#ffbc71', 'M42 565H50V582H42ZM60 565H68V582H60ZM64 675H75V695H64ZM82 675H93V695H82ZM175 680H185V696H175ZM214 644H221V656H214ZM233 644H240V656H233Z' +
          'M455 686H467V700H455ZM477 686H489V700H477ZM548 633H554V643H548ZM596 656H602V665H596ZM663 704H673V720H663ZM741 654H746V663H741ZM841 625H847V638H841Z' +
          'M878 688H889V705H878ZM899 688H910V705H899ZM1005 613H1013V625H1005ZM1084 661H1091V671H1084ZM1123 672H1133V689H1123ZM1144 672H1154V689H1144Z' +
          'M1258 607H1266V619H1258ZM1303 675H1314V694H1303ZM1374 638H1385V660H1374ZM1393 638H1404V660H1393Z', Math.round(lights * .72) / 100);
    }
    return out;
  }


  var MIN = 60000;
  /** The picture for a moment. t = that day's [fajr, sunrise, dhuhr, asr, maghrib, isha] in ms. */
  function slotAt(now, t) {
    var k = [[t[0] - 45 * MIN, 195], [t[0], 240], [t[1], 330], [t[1] + 60 * MIN, 405], [t[2], 720], [t[3], 900],
      [t[4] - 25 * MIN, 1065], [t[4], 1095], [t[5], 1200]];
    // Far north a short night can put two of these out of order.
    for (var i = 1; i < k.length; i++) if (k[i][0] < k[i - 1][0]) k[i][0] = k[i - 1][0];
    if (!(now > k[0][0] && now < k[k.length - 1][0])) return 0;
    for (i = 1; now > k[i][0]; i++);
    var m = k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (now - k[i - 1][0]) / Math.max(1, k[i][0] - k[i - 1][0]);
    // The night and the middle of the day are one picture each.
    if (m < 210) return 0;
    return m >= 570 && m < 885 ? 570 : Math.floor(m / 15) * 15;
  }
  /** id keeps the gradients of two pictures on one page apart. */
  function svg(slot, id) {
    var s = sample(slot), n = 'scene-' + id + '-';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810" width="100%" height="100%" ' +
      'preserveAspectRatio="xMinYMid slice" aria-hidden="true" focusable="false">' +
      sky(n, s) + quarter(s.p) + monument(s.p) + roofs(n, s.p, s.lamp) + '</svg>';
  }

  var api = { slotAt: slotAt, svg: svg };
  root.HomeScene = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
