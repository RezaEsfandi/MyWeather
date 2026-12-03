"use strict";

const searchForm = document.querySelector("#search-form");
const cityInput = document.querySelector("#city-input");
const searchButton = document.querySelector("#search-button");
const message = document.querySelector("#message");
const cityResults = document.querySelector("#city-results");
const resultsList = document.querySelector("#results-list");
let matchingCities = [];

// Show search feedback in the page and announce it to screen readers.
function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("message-error", isError);
}

// Lock all city selection controls while an API request is in flight.
function setBusy(isBusy) {
    searchButton.disabled = isBusy;
    searchForm.setAttribute("aria-busy", String(isBusy));
    for (const button of resultsList.querySelectorAll("button")) {
        button.disabled = isBusy;
    }
}

// Get JSON and treat unsuccessful HTTP responses as errors.
async function fetchJson(url) {
    const response = await fetch(url);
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

// Confirm which city the user selected.
function showCity(city) {
    renderResults([]);
    showMessage(`شهر انتخاب‌شده: ${city.name}`);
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
            showCity(cities[0]);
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

// Select the city represented by a result button.
function handleResultClick(event) {
    const button = event.target.closest("button[data-index]");
    if (button && !searchButton.disabled) {
        showCity(matchingCities[button.dataset.index]);
    }
}

searchForm.addEventListener("submit", handleSearch);
resultsList.addEventListener("click", handleResultClick);
