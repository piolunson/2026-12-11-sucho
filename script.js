(function () {
  "use strict";

  var STORAGE_KEY = "sucho-v1";

  var FABRICS = [
    { id: "syntetyk", name: "Syntetyk", hours: 2.5, hint: "Cienkie tkaniny oddają wodę szybko." },
    { id: "bawelna", name: "Bawełna", hours: 4, hint: "Koszulki i pościel w typowym tempie." },
    { id: "delikatne", name: "Delikatne", hours: 4, hint: "Unikaj ostrego słońca i grzejnika." },
    { id: "reczniki", name: "Ręczniki", hours: 7, hint: "Frotte trzyma wodę dłużej." },
    { id: "jeans", name: "Jeansy", hours: 8.5, hint: "Denim potrzebuje długiego suchego okna." },
    { id: "welna", name: "Wełna", hours: 9, hint: "Susz na płasko, bez wyżymania." }
  ];

  var WD = ["niedz.", "pon.", "wt.", "śr.", "czw.", "pt.", "sob."];

  function clamp(n, a, b) {
    return Math.min(b, Math.max(a, n));
  }

  function hourRate(h) {
    var t = clamp(h.temp, -8, 36);
    var rate = 1 + (t - 18) * 0.05;
    rate *= 1 - (clamp(h.rh, 15, 100) - 55) * 0.011;
    rate *= 0.82 + Math.min(clamp(h.wind, 0, 35), 28) * 0.016;
    rate *= 1 - (clamp(h.clouds, 0, 100) / 100) * 0.15;
    if (!h.isDay) rate *= 0.7;
    if (h.prob >= 25 || h.precip >= 0.05) rate *= 0.75;
    return clamp(rate, 0.12, 1.8);
  }

  var REF_RATE = hourRate({ temp: 18, rh: 55, wind: 12, clouds: 40, isDay: true, precip: 0, prob: 0 });

  function blockReason(h) {
    if (h.temp <= 0) return "mróz";
    if (h.precip >= 0.2) return "deszcz";
    if (h.prob >= 45) return "deszcz";
    return null;
  }

  function simulate(hours, start, baseHours) {
    var progress = 0;
    var limit = Math.min(hours.length, start + 36);
    var i;
    var reason;
    var step;
    var prev;
    var frac;
    for (i = start; i < limit; i += 1) {
      reason = blockReason(hours[i]);
      if (reason) {
        return {
          done: false,
          start: start,
          end: i,
          progress: progress,
          reason: reason,
          hoursUsed: i - start
        };
      }
      step = hourRate(hours[i]) / REF_RATE;
      progress += step;
      if (progress >= baseHours) {
        prev = progress - step;
        frac = step === 0 ? 1 : clamp((baseHours - prev) / step, 0, 1);
        return {
          done: true,
          start: start,
          end: i + 1,
          progress: progress,
          reason: null,
          hoursUsed: i - start + frac
        };
      }
    }
    reason = hours[start] ? blockReason(hours[start]) : null;
    return {
      done: false,
      start: start,
      end: limit,
      progress: progress,
      reason: reason || "za krótko",
      hoursUsed: Math.max(0, limit - start)
    };
  }

  function bestPlan(hours, from, baseHours) {
    var now = simulate(hours, from, baseHours);
    var complete = null;
    var partial = null;
    var last = Math.min(hours.length, from + 48);
    var s;
    var sim;
    var finish;
    var bestFinish;
    for (s = from; s < last; s += 1) {
      if (blockReason(hours[s])) continue;
      sim = simulate(hours, s, baseHours);
      if (sim.done) {
        finish = s + sim.hoursUsed;
        bestFinish = complete ? complete.start + complete.hoursUsed : Infinity;
        if (!complete || finish < bestFinish - 0.05 || (Math.abs(finish - bestFinish) <= 0.05 && s < complete.start)) {
          complete = sim;
        }
      } else if (sim.hoursUsed > 0 && (!partial || sim.progress > partial.progress)) {
        partial = sim;
      }
    }
    return { now: now, best: complete || partial, complete: Boolean(complete) };
  }

  function choose(plan) {
    var now = plan.now;
    var best = plan.best;
    if (!plan.complete || !best) {
      return { recommended: best || now, waited: false };
    }
    if (now.done && now.start + now.hoursUsed <= best.start + best.hoursUsed + 1) {
      return { recommended: now, waited: false };
    }
    return { recommended: best, waited: best.start !== now.start };
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function addHours(iso, amount) {
    var date = iso.slice(0, 10).split("-").map(Number);
    var time = iso.slice(11, 16).split(":").map(Number);
    var dt = new Date(Date.UTC(date[0], date[1] - 1, date[2], time[0], time[1]));
    dt.setUTCMinutes(dt.getUTCMinutes() + Math.round(amount * 60));
    return (
      dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate()) +
      "T" + pad(dt.getUTCHours()) + ":" + pad(dt.getUTCMinutes())
    );
  }

  function addDays(dateStr, n) {
    var p = dateStr.split("-").map(Number);
    var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate());
  }

  function weekday(iso) {
    var p = iso.slice(0, 10).split("-").map(Number);
    return WD[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
  }

  function labelWhen(iso, nowIso) {
    var time = iso.slice(11, 16);
    var day = iso.slice(0, 10);
    var today = nowIso.slice(0, 10);
    if (day === today) return time;
    if (day === addDays(today, 1)) return "jutro " + time;
    return weekday(iso) + " " + time;
  }

  function hoursLabel(n) {
    var rounded = Math.round(n * 2) / 2;
    var text = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 }).format(rounded);
    var whole = Math.floor(rounded);
    var mod10 = whole % 10;
    var mod100 = whole % 100;
    var word = "godzin";
    if (!Number.isInteger(rounded)) word = "godziny";
    else if (mod10 === 1 && mod100 !== 11) word = "godzina";
    else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "godziny";
    return text + " " + word;
  }

  function num(n, digits) {
    return new Intl.NumberFormat("pl-PL", {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits
    }).format(n);
  }

  function fabricById(id) {
    var i;
    for (i = 0; i < FABRICS.length; i += 1) {
      if (FABRICS[i].id === id) return FABRICS[i];
    }
    return FABRICS[1];
  }

  function indexAt(hours, timeZone, date) {
    var key = nowKey(timeZone, date);
    var idx = -1;
    var i;
    for (i = 0; i < hours.length; i += 1) {
      if (hours[i].time >= key) {
        idx = i;
        break;
      }
    }
    if (idx < 0) idx = hours.length - 1;
    return idx;
  }

  function nowKey(timeZone, date) {
    var fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23"
    });
    var parts = {};
    fmt.formatToParts(date || new Date()).forEach(function (p) {
      parts[p.type] = p.value;
    });
    return parts.year + "-" + parts.month + "-" + parts.day + "T" + pad(Number(parts.hour)) + ":00";
  }

  function parseForecast(data) {
    var h = data.hourly;
    var hours = [];
    var i;
    for (i = 0; i < h.time.length; i += 1) {
      hours.push({
        time: h.time[i],
        temp: h.temperature_2m[i],
        apparent: h.apparent_temperature[i],
        rh: h.relative_humidity_2m[i],
        precip: h.precipitation[i] || 0,
        prob: h.precipitation_probability[i] == null ? 0 : h.precipitation_probability[i],
        wind: h.wind_speed_10m[i],
        clouds: h.cloud_cover[i],
        isDay: h.is_day[i] === 1
      });
    }
    return { hours: hours, timezone: data.timezone || "Europe/Warsaw" };
  }

  function confidence(hours, sim) {
    var slice = hours.slice(sim.start, Math.max(sim.end, sim.start + 1));
    var maxProb = 0;
    var i;
    for (i = 0; i < slice.length; i += 1) {
      if (slice[i].prob > maxProb) maxProb = slice[i].prob;
    }
    if (!sim.done) return "To tylko szacunek — warunki się zmieniają.";
    if (maxProb >= 30 || sim.hoursUsed > 14) return "Są wątpliwości. Zerknij w niebo, zanim wyjdziesz.";
    return "Duża szansa, jeśli prognoza się utrzyma.";
  }

  function describe(hours, from, fabric, plan) {
    var picked = choose(plan);
    var rec = picked.recommended;
    var nowIso = hours[from].time;
    var startIso = hours[Math.min(rec.start, hours.length - 1)].time;
    var endIso = addHours(startIso, rec.hoursUsed || 0);
    var pct = Math.max(0, Math.min(99, Math.round((rec.progress / fabric.hours) * 100)));
    var slow = rec.done && rec.hoursUsed > fabric.hours * 1.45;
    var tone = "ok";
    var title;
    var text;
    var metric;
    if (!rec.done) {
      tone = "bad";
      metric = rec.progress <= 0 ? "—" : pct + "%";
      if (rec.reason === "mróz" && rec.hoursUsed === 0) {
        title = "Zostaw w domu";
        text = "Jest mróz. Mokre pranie zamarznie, zamiast wyschnąć.";
      } else if (rec.reason === "deszcz" && rec.hoursUsed === 0) {
        title = "Nie wywieszaj";
        text = "Najbliższe godziny są deszczowe. Lepiej suszyć w środku.";
      } else if (rec.reason === "mróz") {
        title = "Przerwie to mróz";
        text = rec.start === from
          ? "Jeśli wywiesisz teraz, dojdzie do około " + pct + "%, potem temperatura spadnie poniżej zera."
          : "Od " + labelWhen(startIso, nowIso) + " dojdzie do około " + pct + "%, potem temperatura spadnie poniżej zera.";
      } else if (rec.reason === "deszcz") {
        title = "Przerwie to deszcz";
        text = rec.start === from
          ? "Jeśli wywiesisz teraz, dojdzie do około " + pct + "% i zacznie padać."
          : "Od " + labelWhen(startIso, nowIso) + " dojdzie do około " + pct + "% i zacznie padać.";
      } else {
        title = "Nie zdąży w tej prognozie";
        text = "Najdłuższe okno od " + labelWhen(startIso, nowIso) + " daje około " + pct + "% suchego prania.";
      }
    } else if (!picked.waited && !slow) {
      tone = "good";
      metric = hoursLabel(rec.hoursUsed);
      title = "Tak, wywieś teraz";
      text = "Suche około " + labelWhen(endIso, nowIso) + ".";
    } else if (!picked.waited && slow) {
      tone = "ok";
      metric = hoursLabel(rec.hoursUsed);
      title = "Wyschnie, ale wolno";
      text = "Jak wywiesisz teraz, suche około " + labelWhen(endIso, nowIso) + ".";
    } else {
      tone = "ok";
      metric = hoursLabel(rec.hoursUsed);
      title = "Poczekaj na suche okno";
      text = "Najlepiej od " + labelWhen(startIso, nowIso) + ". Suche około " + labelWhen(endIso, nowIso) + ".";
    }
    return {
      tone: tone,
      title: title,
      text: text,
      metric: metric,
      note: confidence(hours, rec) + " W domu: około " + hoursLabel(fabric.hours) + ".",
      recommended: rec,
      waited: picked.waited
    };
  }

  function makeTips(fabric, hours, rec) {
    var tips = [];
    var focus = hours[Math.min(rec.start, hours.length - 1)];
    if (fabric.id === "welna") tips.push("Wełnę rozłóż na płasko i nie wyżymaj.");
    if (fabric.id === "delikatne") tips.push("Delikatne rzeczy trzymaj w cieniu.");
    if (focus && focus.wind >= 25) tips.push("Mocny wiatr — przypnij pranie klamerkami.");
    if (focus && focus.temp > 0 && focus.temp < 6) tips.push("Jest zimno, więc na zewnątrz będzie wyraźnie wolniej niż w domu.");
    if (focus && focus.rh >= 85) tips.push("Powietrze jest bardzo wilgotne. W mieszkaniu może być szybciej.");
    if (!rec.done && rec.reason === "deszcz" && rec.hoursUsed > 0) {
      tips.push("Jeśli już wisi, zdejmij to przed deszczem.");
    }
    if (!tips.length) tips.push("Rozwieś rzeczy tak, żeby nie stykały się ze sobą.");
    return tips.slice(0, 3);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      var map = { "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "#39" };
      return "&" + map[c] + ";";
    });
  }

  function loadStore() {
    var empty = { fabric: "bawelna", saved: [], last: null, cache: null };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      var data = JSON.parse(raw);
      return {
        fabric: fabricById(data.fabric).id,
        saved: Array.isArray(data.saved) ? data.saved.slice(0, 8) : [],
        last: data.last || null,
        cache: data.cache || null
      };
    } catch (err) {
      return empty;
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (err) {
      /* prywatny tryb przeglądarki może blokować zapis */
    }
  }

  function placeKey(p) {
    return Number(p.lat).toFixed(2) + "," + Number(p.lon).toFixed(2);
  }

  function placeSub(p) {
    if (p.admin || p.country) return [p.admin, p.country].filter(Boolean).join(", ");
    var ns = p.lat >= 0 ? "N" : "S";
    var ew = p.lon >= 0 ? "E" : "W";
    return Math.abs(p.lat).toFixed(2) + "° " + ns + ", " + Math.abs(p.lon).toFixed(2) + "° " + ew;
  }

  var state = {
    store: null,
    place: null,
    hours: [],
    from: 0,
    timezone: "Europe/Warsaw",
    fetchedAt: null,
    stale: false,
    loading: false
  };

  var els = {};
  var abortCtrl = null;

  function setStatus(message, kind) {
    els.status.textContent = message || "";
    if (kind) els.status.dataset.kind = kind;
    else delete els.status.dataset.kind;
  }

  function setLoading(on) {
    state.loading = on;
    els.searchBtn.disabled = on;
    els.geo.disabled = on;
    if (els.refresh) els.refresh.disabled = on;
  }

  function renderFabrics() {
    els.fabricList.innerHTML = FABRICS.map(function (f) {
      var checked = f.id === state.store.fabric ? " checked" : "";
      return (
        '<label class="chip"><input type="radio" name="fabric" value="' + f.id + '"' + checked + ">" +
        "<span>" + esc(f.name) + "</span></label>"
      );
    }).join("");
  }

  function renderSaved() {
    var items = state.store.saved;
    els.savedSection.hidden = items.length === 0;
    els.saved.innerHTML = items.map(function (p, i) {
      return (
        '<li class="saved-item"><button type="button" class="place" data-i="' + i + '">' +
        "<span>" + esc(p.name) + "</span><span class=\"sub\">" + esc(placeSub(p)) + "</span></button>" +
        '<button type="button" class="remove" data-remove="' + i + '" aria-label="Usuń ' + esc(p.name) + '">Usuń</button></li>'
      );
    }).join("");
    syncSaveButton();
  }

  function syncSaveButton() {
    if (!els.save || !state.place) return;
    var key = placeKey(state.place);
    var exists = state.store.saved.some(function (p) { return placeKey(p) === key; });
    els.save.textContent = exists ? "Usuń z listy" : "Zapisz miejscowość";
    els.save.dataset.mode = exists ? "remove" : "save";
  }

  function renderTimeline(view) {
    var hours = state.hours;
    var from = state.from;
    var rec = view.recommended;
    var today = hours[from].time.slice(0, 10);
    var groups = [];
    var current = null;
    var i;
    var h;
    var day;
    var cls;
    var reason;
    var rate;
    var pos;
    var title;
    for (i = from; i < hours.length; i += 1) {
      h = hours[i];
      day = h.time.slice(0, 10);
      if (!current || current.day !== day) {
        current = { day: day, bars: [] };
        groups.push(current);
      }
      reason = blockReason(h);
      rate = hourRate(h) / REF_RATE;
      cls = "bar";
      if (reason === "mróz") cls += " freeze";
      else if (reason === "deszcz") cls += " rain";
      else if (rate < 0.7) cls += " slow";
      else cls += " good";
      pos = i;
      if (rec.hoursUsed > 0 && pos >= rec.start && pos < rec.start + rec.hoursUsed) cls += " in-window";
      title = labelWhen(h.time, hours[from].time) + ", " + num(h.temp, 0) + "°, " +
        (reason || "sucho") + ", wiatr " + num(h.wind, 0) + " km/h";
      current.bars.push('<i class="' + cls + '" title="' + esc(title) + '"></i>');
    }
    els.timeline.innerHTML = groups.map(function (g) {
      var label = g.day === today ? "Dziś" : g.day === addDays(today, 1) ? "Jutro" : weekday(g.day) + " " + Number(g.day.slice(8, 10)) + "." + Number(g.day.slice(5, 7));
      return '<div class="day"><p>' + label + '</p><div class="bars">' + g.bars.join("") + "</div></div>";
    }).join("");
  }

  function renderStats(view) {
    var h = state.hours[Math.min(view.recommended.start, state.hours.length - 1)];
    var rows = [
      ["Temperatura", num(h.temp, 0) + "°"],
      ["Odczuwalna", num(h.apparent, 0) + "°"],
      ["Wilgotność", num(h.rh, 0) + "%"],
      ["Wiatr", num(h.wind, 0) + " km/h"],
      ["Opady", num(h.precip, 1) + " mm · " + num(h.prob, 0) + "%"],
      ["Zachmurzenie", num(h.clouds, 0) + "%"]
    ];
    els.stats.innerHTML = rows.map(function (row) {
      return "<div><dt>" + row[0] + "</dt><dd>" + row[1] + "</dd></div>";
    }).join("");
  }

  function renderTips(fabric, view) {
    els.tips.innerHTML = makeTips(fabric, state.hours, view.recommended).map(function (t) {
      return "<li>" + esc(t) + "</li>";
    }).join("");
  }

  function renderResult() {
    if (!state.place || !state.hours.length) return;
    var fabric = fabricById(state.store.fabric);
    var plan = bestPlan(state.hours, state.from, fabric.hours);
    var view = describe(state.hours, state.from, fabric, plan);
    els.wynik.hidden = false;
    els.placeName.textContent = state.place.name;
    els.placeSub.textContent = placeSub(state.place);
    els.verdict.dataset.tone = view.tone;
    els.metric.textContent = view.metric;
    els.verdictTitle.textContent = view.title;
    els.verdictText.textContent = view.text;
    els.verdictNote.textContent = view.note;
    var when = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" }).format(state.fetchedAt || new Date());
    els.updated.textContent = (state.stale ? "Ostatnia zapisana prognoza z " : "Prognoza z ") + when + ", czas miejscowy.";
    renderTimeline(view);
    renderStats(view);
    renderTips(fabric, view);
    syncSaveButton();
  }

  function applyPayload(place, parsed, fetchedAt, stale) {
    state.place = place;
    state.hours = parsed.hours;
    state.timezone = parsed.timezone;
    state.from = indexAt(parsed.hours, parsed.timezone);
    state.fetchedAt = new Date(fetchedAt);
    state.stale = Boolean(stale);
    state.store.last = place;
    state.store.cache = {
      at: fetchedAt,
      key: placeKey(place),
      timezone: parsed.timezone,
      hours: parsed.hours
    };
    saveStore(state.store);
    renderSaved();
    renderResult();
  }

  function cacheStillUseful(cache, place) {
    if (!cache || !cache.hours || !cache.hours.length) return false;
    if (place && cache.key !== placeKey(place)) return false;
    var key = nowKey(cache.timezone || "Europe/Warsaw");
    var left = 0;
    var i;
    for (i = 0; i < cache.hours.length; i += 1) {
      if (cache.hours[i].time >= key) left += 1;
    }
    return left >= 3;
  }

  function takeControl() {
    if (abortCtrl) abortCtrl.abort();
    abortCtrl = new AbortController();
    return abortCtrl.signal;
  }

  function fetchForecast(place, signal) {
    var params = new URLSearchParams({
      latitude: String(place.lat),
      longitude: String(place.lon),
      hourly: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,cloud_cover,is_day",
      forecast_days: "3",
      timezone: "auto",
      wind_speed_unit: "kmh"
    });
    return fetch("https://api.open-meteo.com/v1/forecast?" + params.toString(), { signal: signal }).then(function (res) {
      if (!res.ok) throw new Error("http");
      return res.json();
    }).then(function (data) {
      if (!data.hourly || !data.hourly.time) throw new Error("shape");
      return parseForecast(data);
    });
  }

  function loadPlace(place) {
    var signal = takeControl();
    setLoading(true);
    setStatus("Pobieram prognozę dla: " + place.name + "…");
    els.results.hidden = true;
    fetchForecast(place, signal).then(function (parsed) {
      setLoading(false);
      setStatus("");
      applyPayload(place, parsed, Date.now(), false);
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      setLoading(false);
      var cache = state.store.cache;
      if (cacheStillUseful(cache, place)) {
        setStatus("Brak sieci albo serwis nie odpowiada. Pokazuję ostatnią zapisaną prognozę.", "error");
        applyPayload(place, { hours: cache.hours, timezone: cache.timezone }, cache.at, true);
        return;
      }
      setStatus("Nie udało się pobrać prognozy. Sprawdź połączenie i spróbuj ponownie.", "error");
    });
  }

  function search(query) {
    var q = query.trim();
    if (q.length < 2) {
      setStatus("Wpisz co najmniej dwie litery.", "error");
      return;
    }
    var signal = takeControl();
    setLoading(true);
    setStatus("Szukam miejscowości…");
    els.results.hidden = true;
    var url = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=5&language=pl&format=json";
    fetch(url, { signal: signal }).then(function (res) {
      if (!res.ok) throw new Error("http");
      return res.json();
    }).then(function (data) {
      setLoading(false);
      var list = (data.results || []).filter(function (r) {
        return typeof r.latitude === "number" && typeof r.longitude === "number";
      });
      list.sort(function (a, b) {
        return (b.population || 0) - (a.population || 0);
      });
      var cities = list.filter(function (r) {
        return r.feature_code && r.feature_code.indexOf("PPL") === 0;
      });
      if (cities.length) list = cities;
      if (!list.length) {
        setStatus("Nie znaleziono miejscowości. Spróbuj innej nazwy.", "error");
        return;
      }
      if (list.length === 1) {
        setStatus("");
        loadPlace(toPlace(list[0]));
        return;
      }
      setStatus("Wybierz miejscowość.");
      els.results.hidden = false;
      els.results.innerHTML = list.map(function (r, i) {
        var sub = [r.admin1, r.country].filter(Boolean).join(", ");
        return '<li><button type="button" data-i="' + i + '"><span>' + esc(r.name) + '</span><span class="sub">' + esc(sub) + "</span></button></li>";
      }).join("");
      els.results._places = list.map(toPlace);
      var first = els.results.querySelector("button");
      if (first) first.focus();
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      setLoading(false);
      setStatus("Nie udało się wyszukać miejscowości. Sprawdź połączenie.", "error");
    });
  }

  function toPlace(r) {
    return {
      name: r.name,
      admin: r.admin1 || "",
      country: r.country || "",
      lat: r.latitude,
      lon: r.longitude
    };
  }

  function useGeo() {
    if (!navigator.geolocation) {
      setStatus("Ta przeglądarka nie udostępnia lokalizacji.", "error");
      return;
    }
    setLoading(true);
    setStatus("Ustalam lokalizację…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      setLoading(false);
      loadPlace({
        name: "Twoja lokalizacja",
        admin: "",
        country: "",
        lat: pos.coords.latitude,
        lon: pos.coords.longitude
      });
    }, function (err) {
      setLoading(false);
      if (err && err.code === 1) setStatus("Brak zgody na lokalizację. Wpisz miejscowość.", "error");
      else setStatus("Nie udało się odczytać lokalizacji.", "error");
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  function toggleSave() {
    if (!state.place) return;
    var key = placeKey(state.place);
    var idx = -1;
    state.store.saved.forEach(function (p, i) {
      if (placeKey(p) === key) idx = i;
    });
    if (idx >= 0) state.store.saved.splice(idx, 1);
    else state.store.saved.unshift(state.place);
    state.store.saved = state.store.saved.slice(0, 8);
    saveStore(state.store);
    renderSaved();
  }

  function boot() {
    els = {
      status: document.getElementById("status"),
      searchBtn: document.getElementById("search-btn"),
      geo: document.getElementById("geo"),
      refresh: document.getElementById("refresh"),
      results: document.getElementById("results"),
      wynik: document.getElementById("wynik"),
      placeName: document.getElementById("place-name"),
      placeSub: document.getElementById("place-sub"),
      updated: document.getElementById("updated"),
      fabricList: document.getElementById("fabric-list"),
      verdict: document.getElementById("verdict"),
      metric: document.getElementById("metric"),
      verdictTitle: document.getElementById("verdict-title"),
      verdictText: document.getElementById("verdict-text"),
      verdictNote: document.getElementById("verdict-note"),
      timeline: document.getElementById("timeline"),
      stats: document.getElementById("stats"),
      tips: document.getElementById("tips"),
      save: document.getElementById("save"),
      savedSection: document.getElementById("saved-section"),
      saved: document.getElementById("saved")
    };
    state.store = loadStore();
    renderFabrics();
    renderSaved();

    document.getElementById("search-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      search(document.getElementById("query").value);
    });
    els.geo.addEventListener("click", useGeo);
    els.refresh.addEventListener("click", function () {
      if (state.place) loadPlace(state.place);
    });
    els.fabricList.addEventListener("change", function (ev) {
      if (!ev.target || ev.target.name !== "fabric") return;
      state.store.fabric = ev.target.value;
      saveStore(state.store);
      renderResult();
    });
    els.results.addEventListener("click", function (ev) {
      var btn = ev.target.closest("button");
      if (!btn || !els.results._places) return;
      var place = els.results._places[Number(btn.dataset.i)];
      if (place) loadPlace(place);
    });
    els.save.addEventListener("click", toggleSave);
    els.saved.addEventListener("click", function (ev) {
      var remove = ev.target.closest("[data-remove]");
      if (remove) {
        state.store.saved.splice(Number(remove.dataset.remove), 1);
        saveStore(state.store);
        renderSaved();
        return;
      }
      var btn = ev.target.closest("[data-i]");
      if (!btn) return;
      var place = state.store.saved[Number(btn.dataset.i)];
      if (place) loadPlace(place);
    });

    if (state.store.last) loadPlace(state.store.last);
  }

  var api = {
    FABRICS: FABRICS,
    hourRate: hourRate,
    REF_RATE: REF_RATE,
    blockReason: blockReason,
    simulate: simulate,
    bestPlan: bestPlan,
    choose: choose,
    addHours: addHours,
    labelWhen: labelWhen,
    hoursLabel: hoursLabel,
    indexAt: indexAt,
    nowKey: nowKey,
    parseForecast: parseForecast,
    describe: describe,
    makeTips: makeTips
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
