"use strict";

const searchForm = document.querySelector("#search-form");
const cityInput = document.querySelector("#city-input");
const searchButton = document.querySelector("#search-button");
const message = document.querySelector("#message");
const cityResults = document.querySelector("#city-results");
const resultsList = document.querySelector("#results-list");
const recentSection = document.querySelector("#recent-cities");
const recentList = document.querySelector("#recent-list");
const unitButton = document.querySelector("#unit-button");
const emptyView = document.querySelector("#empty-view");
const currentWeather = document.querySelector("#current-weather");
const currentTitle = document.querySelector("#current-title");
const currentCity = document.querySelector("#current-city");
const currentCountry = document.querySelector("#current-country");
const currentTemperature = document.querySelector("#current-temperature");
const currentDescription = document.querySelector("#current-description");
const currentIcon = document.querySelector("#current-icon");
const feelsLike = document.querySelector("#feels-like");
const humidity = document.querySelector("#humidity");
const wind = document.querySelector("#wind");
const weatherSource = document.querySelector("#weather-source");
const receivedTime = document.querySelector("#received-time");
const staleLabel = document.querySelector("#stale-label");
const weeklyWeather = document.querySelector("#weekly-weather");
const forecastList = document.querySelector("#forecast-list");
const forecastCard = document.querySelector("#forecast-card");
const numberFormat = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const weekdayFormat = new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" });
const receiptFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" });
const cacheDuration = 30 * 60 * 1000;
const unitKey = "myweather:temperature-unit";
const recentKey = "myweather:recent-cities";
const unknownCondition = { label: "نامشخص", icon: "❔" };
const weatherGroups = [
    { codes: [0], label: "صاف", icon: "☀️", nightIcon: "🌙" },
    { codes: [1, 2], label: "کمی ابری", icon: "🌤️" },
    { codes: [3], label: "ابری", icon: "☁️" },
    { codes: [45, 48], label: "مه", icon: "🌫️" },
    { codes: [51, 53, 55, 56, 57], label: "نم‌نم باران", icon: "🌦️" },
    { codes: [61, 63, 65, 66, 67], label: "باران", icon: "🌧️" },
    { codes: [71, 73, 75, 77], label: "برف", icon: "❄️" },
    { codes: [80, 81, 82], label: "رگبار باران", icon: "🌧️" },
    { codes: [85, 86], label: "رگبار برف", icon: "🌨️" },
    { codes: [95, 96, 99], label: "رعد و برق", icon: "⛈️" }
];
let matchingCities = [];
let displayedWeather = null;
let unit = readStorage(unitKey) === "F" ? "F" : "C";
const savedCities = readStorage(recentKey);
let recentCities = Array.isArray(savedCities) ? savedCities.filter(isValidCity).slice(0, 5) : [];

// Show search feedback in the page and announce it to screen readers.
function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("message-error", isError);
}

// Lock all city selection controls while an API request is in flight.
function setBusy(isBusy) {
    searchButton.disabled = isBusy;
    searchForm.setAttribute("aria-busy", String(isBusy));
    for (const button of document.querySelectorAll("#results-list button, #recent-list button")) {
        button.disabled = isBusy;
    }
}

// Check the HTTP status and time out a connection that stops responding.
async function fetchJson(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout?.(15000) });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
}

// Accept only results that can be used to request the city's forecast.
function isValidCity(city) {
    return typeof city?.name === "string" && city.name.trim() !== "" &&
        Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
        Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

// Find up to five cities using a URL-encoded name.
async function searchCities(name) {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({ name, count: "5", language: "fa" });
    const data = await fetchJson(url);
    return Array.isArray(data?.results) ? data.results.filter(isValidCity).slice(0, 5) : [];
}

// Replace the result list with selectable cities and their regions.
function renderResults(cities) {
    matchingCities = cities;
    resultsList.replaceChildren();
    for (const [index, city] of cities.entries()) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        const name = document.createElement("bdi");
        const region = document.createElement("bdi");

        button.type = "button";
        button.className = "result-button";
        button.dataset.index = index;
        name.textContent = city.name;
        region.className = "result-meta";
        region.textContent = `${city.admin1 || "استان نامشخص"}، ${city.country || "کشور نامشخص"}`;
        button.append(name, region);
        item.append(button);
        resultsList.append(item);
    }
    cityResults.hidden = cities.length === 0;
}

// Show recent city shortcuts using the coordinates already saved locally.
function renderRecentCities() {
    recentList.replaceChildren();
    for (const [index, city] of recentCities.entries()) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        const name = document.createElement("bdi");
        button.type = "button";
        button.className = "recent-button";
        button.dataset.index = index;
        if (displayedWeather && weatherKey(displayedWeather.city) === weatherKey(city)) {
            button.setAttribute("aria-current", "true");
        }
        name.textContent = city.name;
        button.append(name);
        item.append(button);
        recentList.append(item);
    }
    recentSection.hidden = recentCities.length === 0;
}

// Keep the newest five distinct cities, moving a revisit to the front.
function rememberCity(city) {
    const { name, latitude, longitude, country, admin1 } = city;
    const key = weatherKey(city);
    const next = [{ name, latitude, longitude, country, admin1 }];
    for (const previous of recentCities) {
        if (next.length < 5 && weatherKey(previous) !== key) {
            next.push(previous);
        }
    }
    recentCities = next;
    saveStorage(recentKey, recentCities);
    renderRecentCities();
}

// Get weather at the selected coordinates using the city's local timezone.
async function fetchWeather(city) {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
        latitude: city.latitude,
        longitude: city.longitude,
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        timezone: "auto",
        forecast_days: "7"
    });
    const data = await fetchJson(url);
    if (!isValidWeather(data)) {
        throw new Error("Invalid weather response");
    }
    return data;
}

// Check the weather structure before using either network or cached data.
function isValidWeather(data) {
    return data?.current !== null && typeof data?.current === "object" &&
        !Array.isArray(data.current) && Array.isArray(data.daily?.time) && data.daily.time.length === 7;
}

// Keep storage failures from interrupting searches in the current session.
function readStorage(key) {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
}

// Store a JSON value when browser storage is available.
function saveStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // The dashboard still works when storage is disabled or full.
    }
}

// Share cached weather across searches for the same coordinates.
function weatherKey(city) {
    return `myweather:forecast:${city.latitude},${city.longitude}`;
}

// Read the saved response and reject invalid timestamps or damaged records.
function readWeatherCache(key) {
    const saved = readStorage(key);
    if (Number.isFinite(saved?.receivedAt) && saved.receivedAt > 0 &&
        saved.receivedAt <= Date.now() && isValidWeather(saved.data)) {
        return saved;
    }
    return null;
}

// Use one WMO code table for both current and forecast conditions.
function getWeatherCondition(code) {
    for (const group of weatherGroups) {
        if (group.codes.includes(code)) {
            return group;
        }
    }
    return unknownCondition;
}

// Format measurements with Persian digits and leave missing values unlabeled.
function formatMeasurement(value, unit, separator = "") {
    return Number.isFinite(value) ? `${numberFormat.format(value)}${separator}${unit}` : "—";
}

// Convert only the displayed value and keep saved temperatures in Celsius.
function formatTemperature(celsius) {
    if (!Number.isFinite(celsius)) {
        return "—";
    }
    const value = unit === "F" ? celsius * 9 / 5 + 32 : celsius;
    return formatMeasurement(value, `°${unit}`);
}

// Show the current unit and announce what pressing the button will do.
function updateUnitButton() {
    unitButton.dataset.unit = unit;
    unitButton.setAttribute("aria-label", unit === "F" ?
        "واحد دما فارنهایت است. تغییر به سلسیوس" : "واحد دما سلسیوس است. تغییر به فارنهایت");
}

// Redraw the displayed weather from Celsius without requesting it again.
function toggleUnit() {
    unit = unit === "C" ? "F" : "C";
    saveStorage(unitKey, unit);
    updateUnitButton();
    if (displayedWeather) {
        renderCurrent(displayedWeather.city, displayedWeather.data.current);
        renderForecast(displayedWeather.data.daily);
    }
}

// Render current measurements and apply the day or night class.
function renderCurrent(city, current) {
    const condition = getWeatherCondition(current.weather_code);
    const isNight = current.is_day === 0;
    const isDay = current.is_day === 1;

    currentCity.textContent = city.name;
    currentCountry.textContent = city.country || "کشور نامشخص";
    currentTemperature.textContent = formatTemperature(current.temperature_2m);
    currentDescription.textContent = condition.label;
    currentIcon.textContent = isNight ? condition.nightIcon || condition.icon : condition.icon;
    feelsLike.textContent = formatTemperature(current.apparent_temperature);
    humidity.textContent = formatMeasurement(current.relative_humidity_2m, "٪");
    wind.textContent = formatMeasurement(current.wind_speed_10m, "کیلومتر بر ساعت", " ");
    currentWeather.classList.toggle("weather-day", isDay);
    currentWeather.classList.toggle("weather-night", isNight);
    emptyView.hidden = true;
    currentWeather.hidden = false;
}

// Read the date in UTC so western time zones use the correct weekday.
function formatWeekday(date, index) {
    if (index === 0) {
        return "امروز";
    }
    const day = new Date(`${date}T00:00:00Z`);
    return Number.isNaN(day.getTime()) ? "نامشخص" : weekdayFormat.format(day);
}

// Build seven forecast cards from parallel daily arrays.
function renderForecast(daily) {
    const cards = document.createDocumentFragment();
    for (const [index, date] of daily.time.entries()) {
        const card = forecastCard.content.cloneNode(true);
        const condition = getWeatherCondition(daily.weather_code?.[index]);
        const icon = card.querySelector(".forecast-icon");
        const isUnknown = condition === unknownCondition;
        const rain = formatMeasurement(daily.precipitation_probability_max?.[index], "٪");

        card.querySelector(".forecast-day").textContent = formatWeekday(date, index);
        icon.textContent = isUnknown ? condition.label : condition.icon;
        icon.setAttribute("aria-label", condition.label);
        icon.title = condition.label;
        icon.classList.toggle("forecast-icon-unknown", isUnknown);
        card.querySelector(".forecast-high").textContent = formatTemperature(daily.temperature_2m_max?.[index]);
        card.querySelector(".forecast-low").textContent = formatTemperature(daily.temperature_2m_min?.[index]);
        card.querySelector(".forecast-rain").textContent = `بارش ${rain}`;
        cards.append(card);
    }
    forecastList.replaceChildren(cards);
    weeklyWeather.hidden = false;
}

// Render both weather panels and identify cached or outdated data.
function renderWeather(city, record, source) {
    displayedWeather = { city, data: record.data };
    renderCurrent(city, record.data.current);
    renderForecast(record.data.daily);

    const ageInMinutes = Math.floor((Date.now() - record.receivedAt) / 60000);
    staleLabel.hidden = source !== "stale";
    weatherSource.textContent = source === "cache" ?
        `حافظهٔ موقت · ${numberFormat.format(ageInMinutes)} دقیقه پیش` : "آخرین دریافت";
    receivedTime.dateTime = new Date(record.receivedAt).toISOString();
    receivedTime.textContent = receiptFormat.format(record.receivedAt);
    rememberCity(city);
    renderResults([]);
    currentTitle.focus({ preventScroll: true });
}

// Reuse fresh cached weather and replace older records after a successful fetch.
async function showCity(city) {
    const key = weatherKey(city);
    const saved = readWeatherCache(key);
    if (saved && Date.now() - saved.receivedAt < cacheDuration) {
        renderWeather(city, saved, "cache");
        showMessage("");
        return;
    }

    showMessage(`در حال دریافت وضعیت هوای ${city.name}…`);
    let data;
    try {
        data = await fetchWeather(city);
    } catch {
        if (saved) {
            renderWeather(city, saved, "stale");
            showMessage("دریافت دادهٔ تازه ممکن نبود. آخرین دادهٔ ذخیره‌شده نمایش داده می‌شود.", true);
        } else {
            showMessage(`دریافت وضعیت هوای ${city.name} انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.`, true);
        }
        return;
    }

    const record = { data, receivedAt: Date.now() };
    saveStorage(key, record);
    renderWeather(city, record, "live");
    showMessage("");
}

// Handle both the search button and Enter through the form.
async function handleSearch(event) {
    event.preventDefault();
    if (searchButton.disabled) {
        return;
    }

    const name = cityInput.value.trim();
    renderResults([]);
    cityInput.removeAttribute("aria-invalid");
    if (!name) {
        cityInput.setAttribute("aria-invalid", "true");
        showMessage("نام یک شهر را وارد کنید.", true);
        cityInput.focus();
        return;
    }

    setBusy(true);
    showMessage("در حال جستجوی شهر…");
    try {
        const cities = await searchCities(name);
        if (cities.length === 0) {
            showMessage("شهری با این نام پیدا نشد", true);
        } else if (cities.length === 1) {
            await showCity(cities[0]);
        } else {
            renderResults(cities);
            showMessage("");
        }
    } catch {
        showMessage("جستجوی شهر انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", true);
    } finally {
        setBusy(false);
    }
}

// Load the city represented by a search result or recent city button.
async function handleCityClick(event) {
    const button = event.target.closest("button[data-index]");
    if (button && !searchButton.disabled) {
        const cities = event.currentTarget === recentList ? recentCities : matchingCities;
        setBusy(true);
        try {
            await showCity(cities[button.dataset.index]);
        } finally {
            setBusy(false);
        }
    }
}

searchForm.addEventListener("submit", handleSearch);
resultsList.addEventListener("click", handleCityClick);
recentList.addEventListener("click", handleCityClick);
unitButton.addEventListener("click", toggleUnit);
updateUnitButton();
renderRecentCities();
