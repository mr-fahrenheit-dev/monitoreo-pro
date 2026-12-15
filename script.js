const RATE_CACHE_KEYS = {
    bcv: "bcv_guardado",
    promedio: "prom_guardado",
    updatedAt: "hora_guardada"
};

const usdInput = document.getElementById("usd-input");
const bsInput = document.getElementById("bs-input");
const bcvRateDisplay = document.getElementById("bcv-rate");
const promRateDisplay = document.getElementById("prom-rate");
const statusText = document.getElementById("status-text");
const updateTimeDisplay = document.getElementById("update-time");
const refreshBtn = document.getElementById("refresh-btn");
const activeRateName = document.getElementById("active-rate-name");
const cardBcv = document.getElementById("card-bcv");
const cardProm = document.getElementById("card-prom");
const copyFeedback = document.getElementById("copy-feedback");
const copyButtons = document.querySelectorAll(".copy-btn");

let storageAvailable = true;
let datosMercado = cargarTasasGuardadas();
let tasaBaseActual = "bcv";
let ultimoCampoEditado = null;
let copyFeedbackTimeout;

function cargarTasasGuardadas() {
    try {
        return {
            bcv: Number.parseFloat(localStorage.getItem(RATE_CACHE_KEYS.bcv)) || 0,
            promedio: Number.parseFloat(localStorage.getItem(RATE_CACHE_KEYS.promedio)) || 0,
            updatedAt: localStorage.getItem(RATE_CACHE_KEYS.updatedAt) || ""
        };
    } catch (error) {
        storageAvailable = false;
        console.error("No se pudieron leer las tasas guardadas.", error);
        return { bcv: 0, promedio: 0, updatedAt: "" };
    }
}

function guardarTasas() {
    try {
        localStorage.setItem(RATE_CACHE_KEYS.bcv, String(datosMercado.bcv));
        localStorage.setItem(RATE_CACHE_KEYS.promedio, String(datosMercado.promedio));
        localStorage.setItem(RATE_CACHE_KEYS.updatedAt, datosMercado.updatedAt);
        storageAvailable = true;
        return true;
    } catch (error) {
        storageAvailable = false;
        console.error("No se pudieron guardar las tasas para usarlas sin conexión.", error);
        return false;
    }
}

function obtenerTasaActiva() {
    return tasaBaseActual === "bcv" ? datosMercado.bcv : datosMercado.promedio;
}

function formatearTasa(tasa) {
    return formatearMonto(tasa, "bs");
}

function formatearMonto(monto, moneda) {
    return Number(monto).toLocaleString(moneda === "usd" ? "en-US" : "es-VE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function leerMonto(valor) {
    const texto = String(valor).trim().replace(/[\s\u00a0]/g, "");
    if (!texto || !/^\d[\d.,]*$/.test(texto)) {
        return Number.NaN;
    }

    const ultimaComa = texto.lastIndexOf(",");
    const ultimoPunto = texto.lastIndexOf(".");
    let entero = texto;
    let decimal = "";

    if (ultimaComa >= 0 && ultimoPunto >= 0) {
        const separadorDecimal = ultimaComa > ultimoPunto ? "," : ".";
        const posicionDecimal = Math.max(ultimaComa, ultimoPunto);
        entero = texto.slice(0, posicionDecimal).replace(/[.,]/g, "");
        decimal = texto.slice(posicionDecimal + 1);
    } else if (ultimaComa >= 0) {
        if (/^\d{1,3}(,\d{3})+$/.test(texto)) {
            entero = texto.replace(/,/g, "");
        } else {
            entero = texto.slice(0, ultimaComa);
            decimal = texto.slice(ultimaComa + 1);
        }
    } else if (ultimoPunto >= 0) {
        if (/^\d{1,3}(\.\d{3})+$/.test(texto)) {
            entero = texto.replace(/\./g, "");
        } else {
            entero = texto.slice(0, ultimoPunto);
            decimal = texto.slice(ultimoPunto + 1);
        }
    }

    if (!/^\d+$/.test(entero) || (decimal && !/^\d+$/.test(decimal))) {
        return Number.NaN;
    }

    return Number(decimal ? `${entero}.${decimal}` : entero);
}

function actualizarTasasEnPantalla() {
    bcvRateDisplay.querySelector("span").textContent = formatearTasa(datosMercado.bcv);
    promRateDisplay.querySelector("span").textContent = formatearTasa(datosMercado.promedio);
}

function recalcularConversion() {
    const tasaActiva = obtenerTasaActiva();

    if (!ultimoCampoEditado) {
        return;
    }

    const campoOrigen = ultimoCampoEditado === "usd" ? usdInput : bsInput;
    const campoDestino = ultimoCampoEditado === "usd" ? bsInput : usdInput;
    const monto = leerMonto(campoOrigen.value);

    if (campoOrigen.value.trim() === "" || !Number.isFinite(monto) || monto < 0 || tasaActiva <= 0) {
        campoDestino.value = "";
        return;
    }

    const resultado = ultimoCampoEditado === "usd" ? monto * tasaActiva : monto / tasaActiva;
    campoDestino.value = formatearMonto(resultado, ultimoCampoEditado === "usd" ? "bs" : "usd");
}

function normalizarCampo(input) {
    const monto = leerMonto(input.value);
    input.value = Number.isFinite(monto) ? String(monto) : "";
}

function formatearCampo(input, moneda) {
    const monto = leerMonto(input.value);
    if (Number.isFinite(monto)) {
        input.value = formatearMonto(monto, moneda);
    }
}

function actualizarNombreTasa() {
    const nombre = tasaBaseActual === "bcv" ? "BCV" : "promedio paralelo";
    activeRateName.textContent = nombre;
}

function seleccionarTasa(tasa) {
    tasaBaseActual = tasa;
    const usaBcv = tasa === "bcv";
    cardBcv.classList.toggle("active-card", usaBcv);
    cardProm.classList.toggle("active-card", !usaBcv);
    cardBcv.setAttribute("aria-pressed", String(usaBcv));
    cardProm.setAttribute("aria-pressed", String(!usaBcv));
    actualizarNombreTasa();
    recalcularConversion();
}

function extraerTasas(data) {
    if (!Array.isArray(data)) {
        throw new Error("La respuesta de tasas tiene un formato inesperado.");
    }

    const oficial = data.find((item) => item?.fuente === "oficial");
    const paralelo = data.find((item) => item?.fuente === "paralelo");
    const bcv = Number(oficial?.promedio);
    const promedio = Number(paralelo?.promedio);

    if (!Number.isFinite(bcv) || bcv <= 0 || !Number.isFinite(promedio) || promedio <= 0) {
        throw new Error("La respuesta no incluye tasas válidas para ambos mercados.");
    }

    return { bcv, promedio };
}

async function cargarTasasEnVivo() {
    statusText.textContent = "Actualizando tasas…";
    refreshBtn.classList.add("is-spinning");
    refreshBtn.disabled = true;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);

    try {
        const respuesta = await fetch("https://ve.dolarapi.com/v1/dolares", {
            signal: controller.signal,
            headers: { Accept: "application/json" }
        });

        if (!respuesta.ok) {
            throw new Error(`El servicio respondió con estado ${respuesta.status}.`);
        }

        const tasas = extraerTasas(await respuesta.json());
        datosMercado.bcv = tasas.bcv;
        datosMercado.promedio = tasas.promedio;
        datosMercado.updatedAt = new Date().toLocaleString("es-VE", {
            dateStyle: "short",
            timeStyle: "short"
        });

        actualizarTasasEnPantalla();
        recalcularConversion();
        const guardado = guardarTasas();
        updateTimeDisplay.textContent = `Última consulta: ${datosMercado.updatedAt}`;
        statusText.textContent = guardado
            ? "Tasas actualizadas"
            : "Tasas actualizadas; no se pudieron guardar para uso sin conexión";
    } catch (error) {
        console.error("No se pudieron actualizar las tasas.", error);
        const tieneDatosGuardados = datosMercado.bcv > 0 && datosMercado.promedio > 0;
        statusText.textContent = tieneDatosGuardados
            ? "Sin conexión: mostrando las últimas tasas guardadas"
            : "No se pudieron cargar las tasas. Revisa tu conexión e inténtalo de nuevo";
    } finally {
        window.clearTimeout(timeoutId);
        refreshBtn.classList.remove("is-spinning");
        refreshBtn.disabled = false;
    }
}

async function copiarMonto(button) {
    const input = button.closest(".input-wrapper").querySelector("input");
    if (!input.value) {
        return;
    }

    try {
        await navigator.clipboard.writeText(input.value);
        copyFeedback.textContent = "Monto copiado al portapapeles";
    } catch (error) {
        console.error("No se pudo copiar el monto.", error);
        copyFeedback.textContent = "No se pudo copiar. Revisa los permisos del navegador";
    }

    window.clearTimeout(copyFeedbackTimeout);
    copyFeedbackTimeout = window.setTimeout(() => {
        copyFeedback.textContent = "";
    }, 2500);
}

usdInput.addEventListener("input", () => {
    ultimoCampoEditado = "usd";
    recalcularConversion();
});

bsInput.addEventListener("input", () => {
    ultimoCampoEditado = "bs";
    recalcularConversion();
});

usdInput.addEventListener("focus", () => normalizarCampo(usdInput));
bsInput.addEventListener("focus", () => normalizarCampo(bsInput));
usdInput.addEventListener("blur", () => formatearCampo(usdInput, "usd"));
bsInput.addEventListener("blur", () => formatearCampo(bsInput, "bs"));

cardBcv.addEventListener("click", () => seleccionarTasa("bcv"));
cardProm.addEventListener("click", () => seleccionarTasa("promedio"));
refreshBtn.addEventListener("click", cargarTasasEnVivo);
copyButtons.forEach((button) => {
    button.addEventListener("click", () => copiarMonto(button));
});

actualizarTasasEnPantalla();
actualizarNombreTasa();
if (datosMercado.updatedAt) {
    updateTimeDisplay.textContent = `Última consulta: ${datosMercado.updatedAt}`;
}
if (!storageAvailable) {
    statusText.textContent = "El almacenamiento está desactivado; las tasas no se conservarán";
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
        console.error("No se pudo registrar el modo sin conexión.", error);
    });
}

cargarTasasEnVivo();
