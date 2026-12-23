// ============================================================
// LA MAPPA DENTRO I FOGLI (⚖ Mercato, 🕊 Diplomazia): una copia leggera della
// carta, con sopra icone e linee. Solo disegno: chi chiama (player-board.js)
// decide colori, segni e cosa la nebbia nasconde.
//
// Le province si copiano UNA volta sola (1,3 MB di tracciati): a ogni render si
// cambiano i riempimenti. Le copie non hanno né id né class="state", se no
// getElementById e provincePaths() di app.js le scambierebbero per quelle vere.
// ============================================================
(function (root) {
    'use strict';
    const NS = 'http://www.w3.org/2000/svg';
    const W_MIN = 24, W_MAX = 900;      // quanto si può stringere e allargare (unità SVG)

    function el(tag, attrs, parent) {
        const e = document.createElementNS(NS, tag);
        Object.keys(attrs || {}).forEach(k => e.setAttribute(k, attrs[k]));
        if (parent) parent.appendChild(e);
        return e;
    }

    // paths(): le province vere. onPick(idProvincia): clic su una provincia.
    function create(opts) {
        const box = document.createElement('div');
        box.className = 'sm-box';
        const svg = el('svg', { class: 'sm-svg', preserveAspectRatio: 'xMidYMid meet' });
        box.appendChild(svg);
        const land = el('g', { class: 'sm-land' }, svg);
        const lines = el('g', { class: 'sm-lines' }, svg);
        const marks = el('g', { class: 'sm-marks' }, svg);
        const copie = new Map(), riquadri = new Map();
        let vista = { x: 500, y: 80, w: 300, h: 200 };
        let voluta = null;      // ultimo riquadro chiesto con fit()
        let chiave = null;      // a chi appartiene la vista (vedi fit)

        const zoom = document.createElement('div');
        zoom.className = 'sm-zoom';
        [['+', 'Avvicina', () => scala(0.7)], ['−', 'Allontana', () => scala(1 / 0.7)],
            ['⤢', 'Inquadra tutto', () => { if (voluta) inquadra(voluta); }]].forEach(([t, tit, fn]) => {
            const b = document.createElement('button');
            b.type = 'button'; b.textContent = t; b.title = tit;
            b.setAttribute('aria-label', tit);
            b.addEventListener('click', fn);
            zoom.appendChild(b);
        });
        box.appendChild(zoom);

        function bbox(p) {
            if (riquadri.has(p.id)) return riquadri.get(p.id);
            let b = null;
            try { const r = p.getBBox(); if (r.width || r.height) b = r; } catch (e) { b = null; }
            riquadri.set(p.id, b);
            return b;
        }
        function copia() {
            if (copie.size) return;
            const f = document.createDocumentFragment();
            opts.paths().forEach(p => {
                const d = p.getAttribute('d');
                if (!d) return;
                const c = el('path', { d, 'data-p': p.id, 'vector-effect': 'non-scaling-stroke' }, f);
                el('title', {}, c);
                copie.set(p.id, c);
            });
            land.appendChild(f);
        }

        // --- vista ---
        function applica() {
            const r = svg.getBoundingClientRect();
            if (!r.width || !r.height) return;
            // Le proporzioni della vista sono sempre quelle del riquadro.
            const cy = vista.y + vista.h / 2;
            vista.h = vista.w * r.height / r.width;
            vista.y = cy - vista.h / 2;
            svg.setAttribute('viewBox', [vista.x, vista.y, vista.w, vista.h].map(v => v.toFixed(2)).join(' '));
            const k = vista.w / r.width;        // unità per pixel
            Array.from(marks.children).forEach(g => {
                // `max` = quanto può crescere il segno in unità di mappa: da lontano
                // le icone rimpiccioliscono invece di coprire il regno.
                const px = +g.getAttribute('data-px'), max = +g.getAttribute('data-max');
                const s = max ? Math.min(k, max / px) : k;
                g.setAttribute('transform', 'translate(' + g.getAttribute('data-x') + ' ' + g.getAttribute('data-y') +
                    ') scale(' + s.toFixed(4) + ')');
            });
        }
        function inquadra(b) {
            const r = svg.getBoundingClientRect();
            const ar = r.width && r.height ? r.width / r.height : 1.5;
            const w = Math.min(W_MAX, Math.max(W_MIN * 2, b.w * 1.18, b.h * 1.3 * ar));
            vista = { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - w / ar / 2, w, h: w / ar };
            applica();
        }
        function scala(f, px, py) {
            const w = Math.min(W_MAX, Math.max(W_MIN, vista.w * f)), q = w / vista.w;
            const cx = px == null ? vista.x + vista.w / 2 : px, cy = py == null ? vista.y + vista.h / 2 : py;
            vista = { x: cx - (cx - vista.x) * q, y: cy - (cy - vista.y) * q, w, h: vista.h * q };
            applica();
        }
        // `chi` = nome della vista: finché resta quello, un render non sposta la
        // mappa sotto le dita del giocatore.
        function fit(ids, chi) {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            const vere = new Map(opts.paths().map(p => [p.id, p]));
            (ids || []).forEach(id => {
                const b = vere.has(id) && bbox(vere.get(id));
                if (!b) return;
                x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
                x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
            });
            if (!isFinite(x0)) return;
            voluta = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
            if (chi !== chiave) { chiave = chi; inquadra(voluta); } else applica();
        }

        // --- dito e rotella ---
        let giu = null, mosso = false;
        svg.addEventListener('pointerdown', e => {
            if (e.button) return;
            giu = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y }; mosso = false;
        });
        svg.addEventListener('pointermove', e => {
            if (!giu) return;
            const dx = e.clientX - giu.x, dy = e.clientY - giu.y;
            if (!mosso && Math.hypot(dx, dy) < 5) return;
            if (!mosso) { mosso = true; try { svg.setPointerCapture(e.pointerId); } catch (x) { /* puntatore già perso */ } }
            const k = vista.w / svg.getBoundingClientRect().width;
            vista.x = giu.vx - dx * k; vista.y = giu.vy - dy * k;
            applica();
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => svg.addEventListener(t, () => { giu = null; }));
        svg.addEventListener('wheel', e => {
            if (root.innerWidth <= 1100) return;    // fogli impilati: la rotella scorre la pagina
            e.preventDefault();
            const r = svg.getBoundingClientRect();
            scala(e.deltaY > 0 ? 1.18 : 1 / 1.18, vista.x + (e.clientX - r.left) / r.width * vista.w,
                vista.y + (e.clientY - r.top) / r.height * vista.h);
        }, { passive: false });
        svg.addEventListener('click', e => {
            if (mosso) { mosso = false; return; }
            const segno = e.target.closest('[data-n]');
            if (segno && azioni[segno.getAttribute('data-n')]) { azioni[segno.getAttribute('data-n')](); return; }
            const p = e.target.closest('[data-p]');
            if (p && opts.onPick) opts.onPick(p.getAttribute('data-p'));
        });
        if (root.ResizeObserver) new root.ResizeObserver(() => { if (voluta && !box._visto) { box._visto = true; inquadra(voluta); } else applica(); }).observe(box);

        // --- disegno ---
        let azioni = {}, n = 0;
        function segna(g, o) {
            if (o.title) el('title', {}, g).textContent = o.title;
            if (o.onClick) { const k = String(n++); azioni[k] = o.onClick; g.setAttribute('data-n', k); g.classList.add('go'); }
        }
        // stile(path) → { fill, cls, title } per ogni provincia.
        function paint(stile) {
            copia();
            azioni = {}; n = 0;
            lines.textContent = ''; marks.textContent = '';
            opts.paths().forEach(p => {
                const c = copie.get(p.id);
                if (!c) return;
                const s = stile(p);
                c.setAttribute('fill', s.fill);
                c.setAttribute('class', s.cls || '');
                c.firstChild.textContent = s.title || '';
            });
        }
        // Una linea: `d` in coordinate della mappa, spessori in pixel. La copia
        // larga e trasparente sotto è la presa per il mouse.
        function line(o) {
            const g = el('g', { class: 'sm-line ' + (o.cls || '') }, lines);
            segna(g, o);
            if (o.onClick || o.title) el('path', { d: o.d, class: 'presa', 'vector-effect': 'non-scaling-stroke' }, g);
            el('path', { d: o.d, class: 'bordo', 'vector-effect': 'non-scaling-stroke' }, g);
            const t = el('path', { d: o.d, class: 'tratto', 'vector-effect': 'non-scaling-stroke' }, g);
            if (o.color) t.style.stroke = o.color;
        }
        // Un segno: `html` disegnato attorno a (0,0) in pixel; `px` = quanto è grande.
        function mark(o) {
            const g = el('g', { class: 'sm-mark ' + (o.cls || ''), 'data-x': o.x, 'data-y': o.y,
                'data-px': o.px || 20, 'data-max': o.max || 0 }, marks);
            g.innerHTML = o.html;
            segna(g, o);
        }
        return { box, paint, line, mark, fit, refit: () => { chiave = null; }, done: applica };
    }

    root.SheetMap = { create };
})(window);
