const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appScript = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

class FakeElement {
    constructor(id = "") {
        this.id = id;
        this.value = "";
        this.textContent = "";
        this.disabled = false;
        this.listeners = {};
        this.attributes = {};
        this.classes = new Set();
        this.classList = {
            add: (name) => this.classes.add(name),
            remove: (name) => this.classes.delete(name),
            toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name)
        };
        this.valueDisplay = { textContent: "" };
    }

    addEventListener(name, callback) {
        this.listeners[name] = callback;
    }

    setAttribute(name, value) {
        this.attributes[name] = value;
    }

    querySelector(selector) {
        if (selector === "span") return this.valueDisplay;
        if (selector === "input") return this.input;
        return null;
    }

    closest() {
        return this.wrapper;
    }

    dispatch(name) {
        this.listeners[name]({ target: this });
    }
}

function createApp({ storageThrows = false } = {}) {
    const ids = [
        "usd-input", "bs-input", "bcv-rate", "prom-rate", "status-text",
        "update-time", "refresh-btn", "active-rate-name",
        "card-bcv", "card-prom", "copy-feedback"
    ];
    const elements = Object.fromEntries(ids.map((id) => [id, new FakeElement(id)]));
    const copyButtons = [new FakeElement(), new FakeElement()];
    const storage = new Map();
    let resolveFetch;

    copyButtons.forEach((button, index) => {
        const wrapper = new FakeElement();
        wrapper.input = index === 0 ? elements["usd-input"] : elements["bs-input"];
        button.wrapper = wrapper;
    });

    const context = {
        AbortController,
        URL,
        console: { error() {} },
        document: {
            getElementById: (id) => elements[id],
            querySelectorAll: () => copyButtons
        },
        fetch: () => new Promise((resolve) => {
            resolveFetch = resolve;
        }),
        localStorage: {
            getItem(key) {
                if (storageThrows) throw new Error("storage blocked");
                return storage.get(key) ?? null;
            },
            setItem(key, value) {
                if (storageThrows) throw new Error("storage blocked");
                storage.set(key, value);
            }
        },
        location: { protocol: "https:" },
        navigator: {},
        window: {
            setTimeout,
            clearTimeout
        },
        setTimeout,
        clearTimeout,
        Number,
        Date
    };

    vm.runInNewContext(appScript, context);

    return {
        elements,
        resolveRates(data, ok = true) {
            resolveFetch({
                ok,
                status: ok ? 200 : 503,
                json: async () => data
            });
        }
    };
}

async function flushPromises() {
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
}

const liveRates = [
    { fuente: "oficial", promedio: 36.5 },
    { fuente: "paralelo", promedio: 40 }
];

test("recalcula y formatea las conversiones según la moneda", async () => {
    const app = createApp();
    app.elements["usd-input"].value = "10";
    app.elements["usd-input"].dispatch("input");

    app.resolveRates(liveRates);
    await flushPromises();

    assert.equal(app.elements["bs-input"].value, "365,00");
    assert.match(app.elements["status-text"].textContent, /Tasas actualizadas/);
});

test("acepta separadores de miles y decimales en ambos formatos comunes", async () => {
    const app = createApp();
    app.resolveRates(liveRates);
    await flushPromises();

    app.elements["usd-input"].value = "10,000.50";
    app.elements["usd-input"].dispatch("input");
    assert.equal(app.elements["bs-input"].value, "365.018,25");

    app.elements["bs-input"].value = "1.234.567,89";
    app.elements["bs-input"].dispatch("input");
    assert.equal(app.elements["usd-input"].value, "33,823.78");
});

test("formatea los montos al salir del campo y los normaliza al editar", async () => {
    const app = createApp();
    const usd = app.elements["usd-input"];
    const bs = app.elements["bs-input"];

    usd.value = "1000.5";
    usd.dispatch("blur");
    assert.equal(usd.value, "1,000.50");
    usd.dispatch("focus");
    assert.equal(usd.value, "1000.5");

    bs.value = "1234.56";
    bs.dispatch("blur");
    assert.equal(bs.value, "1.234,56");
    bs.dispatch("focus");
    assert.equal(bs.value, "1234.56");
});

test("preserva el monto en bolívares y lo recalcula al cambiar la tasa", async () => {
    const app = createApp();
    app.elements["bs-input"].value = "400";
    app.elements["bs-input"].dispatch("input");

    app.resolveRates(liveRates);
    await flushPromises();

    assert.equal(app.elements["usd-input"].value, "10.96");

    app.elements["card-prom"].dispatch("click");
    assert.equal(app.elements["usd-input"].value, "10.00");

    app.elements["card-bcv"].dispatch("click");
    assert.equal(app.elements["usd-input"].value, "10.96");
});

test("muestra un error recuperable si la API devuelve un formato inválido", async () => {
    const app = createApp();
    app.resolveRates({ error: "unavailable" });
    await flushPromises();

    assert.match(app.elements["status-text"].textContent, /No se pudieron cargar/);
    assert.equal(app.elements["refresh-btn"].disabled, false);
});

test("la app sigue inicializando cuando el navegador bloquea localStorage", async () => {
    const app = createApp({ storageThrows: true });
    assert.equal(typeof app.elements["refresh-btn"].listeners.click, "function");

    app.resolveRates(liveRates);
    await flushPromises();

    assert.equal(app.elements["bs-input"].value, "");
    assert.match(app.elements["status-text"].textContent, /no se pudieron guardar/);
});
