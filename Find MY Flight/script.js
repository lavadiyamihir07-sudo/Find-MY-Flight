// script.js - Premium Map Edition

// --- Enhanced Data with Real Coordinates (Approximate) ---
const cityCoords = {
    'Delhi': [28.5562, 77.1000],          // DEL / India
    'Mumbai': [19.0896, 72.8656],         // BOM / India
    'Bangalore': [13.1986, 77.7066],      // BLR / India
    'Chennai': [12.9941, 80.1709],        // MAA / India
    'Ahmedabad': [23.0722, 72.6261],      // AMD / India
    'Kolkata': [22.6520, 88.4467],        // CCU / India
    'Hyderabad': [17.2403, 78.4294],      // HYD / India
    'Dubai': [25.2532, 55.3657]           // DXB / UAE
};

const cityCodes = {
    'Delhi': 'DEL', 'Mumbai': 'BOM', 'Bangalore': 'BLR',
    'Chennai': 'MAA', 'Ahmedabad': 'AMD', 'Kolkata': 'CCU',
    'Hyderabad': 'HYD', 'Dubai': 'DXB'
};

const flightsData = [
    { flightNo: 'AI202', dep: 'Delhi', dest: 'Mumbai', status: 'Delayed', delayTime: 30, reason: 'Bad Weather' },
    { flightNo: 'AI305', dep: 'Mumbai', dest: 'Bangalore', status: 'On Time', delayTime: 0, reason: '' },
    { flightNo: 'AI501', dep: 'Delhi', dest: 'Chennai', status: 'Delayed', delayTime: 20, reason: 'Technical issue' },
    { flightNo: 'AI118', dep: 'Ahmedabad', dest: 'Delhi', status: 'Delayed', delayTime: 15, reason: 'Air traffic' },
    { flightNo: 'AI722', dep: 'Bangalore', dest: 'Kolkata', status: 'On Time', delayTime: 0, reason: '' },
    { flightNo: 'AI903', dep: 'Mumbai', dest: 'Dubai', status: 'Delayed', delayTime: 40, reason: 'Weather issue' },
    { flightNo: 'AI410', dep: 'Chennai', dest: 'Hyderabad', status: 'On Time', delayTime: 0, reason: '' },
    { flightNo: 'AI660', dep: 'Delhi', dest: 'Ahmedabad', status: 'Delayed', delayTime: 10, reason: 'Runway traffic' },
    { flightNo: 'AI845', dep: 'Kolkata', dest: 'Mumbai', status: 'On Time', delayTime: 0, reason: '' },
    { flightNo: 'AI990', dep: 'Bangalore', dest: 'Delhi', status: 'Delayed', delayTime: 25, reason: 'Technical delay' }
];

// --- DOM Elements ---
const views = { home: document.getElementById('home-view') };

const searchElements = { form: document.getElementById('search-form'), input: document.getElementById('search-input'), errorAlert: document.getElementById('error-alert'), resultContainer: document.getElementById('flight-result-container') };
const cardElements = {
    numberHeader: document.getElementById('res-flight-number'),
    status: document.getElementById('res-status'),
    statusContainer: document.getElementById('status-container'),
    depCode: document.getElementById('res-departure'),
    depFull: document.getElementById('res-dep-full'),
    destCode: document.getElementById('res-destination'),
    destFull: document.getElementById('res-dest-full'),
    delaySection: document.getElementById('delay-info'),
    reason: document.getElementById('res-reason'),
    time: document.getElementById('res-time'),
    liveClock: document.getElementById('live-clock'),
    estDuration: document.getElementById('est-duration')
};

// --- State ---
let map = null;
let currentPathLayer = null;
let startMarker = null;
let endMarker = null;
let airplaneMarker = null;
let animationFrameId = null;
let clockInterval = null;
let backgroundPlanes = [];
let bgAnimationFrames = [];

// --- Functions ---
function startClock() {
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(() => {
        const now = new Date();
        cardElements.liveClock.textContent = now.toISOString().substr(11, 8); // Gets HH:MM:SS in UTC
    }, 1000);
}
function switchView(viewName) {
    if (viewName === 'home') {
        views.home.classList.remove('active', 'hidden');
        views.home.classList.add('active');
        searchElements.input.value = '';
        searchElements.errorAlert.classList.add('hidden');
        searchElements.resultContainer.classList.add('hidden');
        setTimeout(initMap, 100);
        startClock();
    }
}


function showError(element, message) {
    element.textContent = message;
    element.classList.remove('hidden', 'success');
}

function showSuccess(element, message) {
    element.textContent = message;
    element.classList.remove('hidden');
    element.classList.add('success');
}

// Auto-load home view on startup
window.addEventListener('DOMContentLoaded', () => {
    switchView('home');
});

// Map Initialization
function initMap() {
    if (map !== null) return; // Already initialized

    // Create map centered roughly over India
    map = L.map('map', {
        zoomControl: false, // Cleaner UI
        attributionControl: false
    }).setView([20.5937, 78.9629], 4);

    // Add CartoDB Dark Matter
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        subdomains: 'abcd',
        maxZoom: 20
    }).addTo(map);

    // Start live background traffic
    startBackgroundTraffic();
}

// Distance calculation (Haversine formula) for Estimated Duration
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Distance in km
}

// Calculate precise bearing between two points
function getBearing(startLat, startLng, endLat, endLng) {
    const startLatRad = startLat * Math.PI / 180;
    const endLatRad = endLat * Math.PI / 180;
    const dLng = (endLng - startLng) * Math.PI / 180;

    const y = Math.sin(dLng) * Math.cos(endLatRad);
    const x = Math.cos(startLatRad) * Math.sin(endLatRad) - Math.sin(startLatRad) * Math.cos(endLatRad) * Math.cos(dLng);

    let brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
}

// Generate points for a Bezier curve (Geodesic simulation)
function getCurvePoints(start, end, numPoints = 100) {
    const points = [];
    if (!start || !end || isNaN(start[0]) || isNaN(end[0])) return points; // Failsafe

    // Control point calculation: midpoint, offset perpendicular to the line
    const midLat = (start[0] + end[0]) / 2;
    const midLng = (start[1] + end[1]) / 2;

    // Offset depends on distance. Simple approximation for visual arc.
    const latDiff = end[0] - start[0];
    const lngDiff = end[1] - start[1];

    // Control point perpendicular to the line
    const controlLat = midLat - (lngDiff * 0.2);
    const controlLng = midLng + (latDiff * 0.2);

    for (let t = 0; t <= 1; t += 1 / numPoints) {
        // Quadratic Bezier Formula: B(t) = (1-t)^2*P0 + 2(1-t)t*P1 + t^2*P2
        const lat = Math.pow(1 - t, 2) * start[0] + 2 * (1 - t) * t * controlLat + Math.pow(t, 2) * end[0];
        const lng = Math.pow(1 - t, 2) * start[1] + 2 * (1 - t) * t * controlLng + Math.pow(t, 2) * end[1];
        if (!isNaN(lat) && !isNaN(lng)) {
            points.push([lat, lng]);
        }
    }
    return points;
}

// Background Traffic Implementation
function clearBackgroundTraffic() {
    backgroundPlanes.forEach(p => map.removeLayer(p));
    backgroundPlanes = [];
    bgAnimationFrames.forEach(f => cancelAnimationFrame(f));
    bgAnimationFrames = [];
}

function startBackgroundTraffic() {
    clearBackgroundTraffic();

    flightsData.forEach((flight, index) => {
        const start = cityCoords[flight.dep];
        const end = cityCoords[flight.dest];
        if (!start || !end) return;

        const curvePoints = getCurvePoints(start, end);
        // Calculate initial bearing
        const initialBearing = curvePoints.length > 1 ? getBearing(curvePoints[0][0], curvePoints[0][1], curvePoints[1][0], curvePoints[1][1]) : 0;

        const iconHtml = `<div style="width: 100%; height: 100%; transform: rotate(${initialBearing - 45}deg);">
                            <img src="https://cdn-icons-png.flaticon.com/512/7893/7893979.png" style="width:100%; height:100%;">
                          </div>`;

        const planeIcon = L.divIcon({ className: 'bg-airplane-icon', html: iconHtml, iconSize: [20, 20], iconAnchor: [10, 10] });
        const marker = L.marker(start, { icon: planeIcon, zIndexOffset: 100 }).addTo(map);
        backgroundPlanes.push(marker);

        // Randomize start time and duration so they aren't synced
        const duration = 15000 + Math.random() * 10000;
        const delay = Math.random() * 5000;

        setTimeout(() => {
            if (!backgroundPlanes.includes(marker)) return;

            let startTime = null;
            function frame(time) {
                if (!backgroundPlanes.includes(marker)) return;
                if (!startTime) startTime = time;

                let elapsed = time - startTime;
                let progress = (elapsed / duration) % 1; // loop continuously

                if (curvePoints.length > 0) {
                    const pointIndex = Math.floor(progress * (curvePoints.length - 1));
                    const currentPoint = curvePoints[pointIndex];
                    const nextPoint = curvePoints[Math.min(pointIndex + 1, curvePoints.length - 1)];

                    marker.setLatLng(currentPoint);

                    if (currentPoint !== nextPoint) {
                        const bearing = getBearing(currentPoint[0], currentPoint[1], nextPoint[0], nextPoint[1]);
                        const iconEl = marker.getElement();
                        if (iconEl && iconEl.firstChild) {
                            iconEl.firstChild.style.transform = `rotate(${bearing - 45}deg)`;
                        }
                    }
                }

                const frameId = requestAnimationFrame(frame);
                bgAnimationFrames[index] = frameId;
            }
            const frameId = requestAnimationFrame(frame);
            bgAnimationFrames[index] = frameId;
        }, delay);
    });
}

// Animate main active plane along a curve
function animatePlane(startCoord, endCoord, duration = 6000) {
    if (animationFrameId) cancelAnimationFrame(animationFrameId);

    const curvePoints = getCurvePoints(startCoord, endCoord);

    // Calculate initial bearing
    const initialBearing = curvePoints.length > 1 ? getBearing(curvePoints[0][0], curvePoints[0][1], curvePoints[1][0], curvePoints[1][1]) : 0;

    const iconHtml = `<div style="width: 100%; height: 100%; transform: rotate(${initialBearing - 45}deg);">
                        <img src="https://cdn-icons-png.flaticon.com/512/7893/7893979.png" style="width:100%; height:100%; filter: drop-shadow(0 10px 10px rgba(0,0,0,0.5)) hue-rotate(180deg) brightness(2);">
                      </div>`;

    const planeIcon = L.divIcon({
        className: 'map-airplane-icon',
        html: iconHtml,
        iconSize: [40, 40],
        iconAnchor: [20, 20]
    });

    if (airplaneMarker) map.removeLayer(airplaneMarker);
    airplaneMarker = L.marker(startCoord, { icon: planeIcon, zIndexOffset: 1000 }).addTo(map);

    let animStartTime = null;
    function frame(time) {
        if (!airplaneMarker || !map.hasLayer(airplaneMarker)) return; // Failsafe
        if (!animStartTime) animStartTime = time;

        let elapsed = time - animStartTime;
        let progress = elapsed / duration;

        if (progress > 1) {
            animatePlane(startCoord, endCoord, duration); // Loop
            return;
        }

        if (curvePoints.length > 0) {
            const pointIndex = Math.floor(progress * (curvePoints.length - 1));
            const currentPoint = curvePoints[pointIndex];
            const nextPoint = curvePoints[Math.min(pointIndex + 1, curvePoints.length - 1)];

            airplaneMarker.setLatLng(currentPoint);

            if (currentPoint !== nextPoint) {
                const bearing = getBearing(currentPoint[0], currentPoint[1], nextPoint[0], nextPoint[1]);
                // Apply rotation to the inner div safely
                const iconEl = airplaneMarker.getElement();
                if (iconEl && iconEl.firstChild) {
                    iconEl.firstChild.style.transform = `rotate(${bearing - 45}deg)`;
                }
            }
        }

        animationFrameId = requestAnimationFrame(frame);
    }

    animationFrameId = requestAnimationFrame(frame);
}

function renderFlight(flight) {
    // Populate Card text
    cardElements.numberHeader.textContent = flight.flightNo;
    cardElements.depCode.textContent = cityCodes[flight.dep];
    cardElements.depFull.textContent = flight.dep;
    cardElements.destCode.textContent = cityCodes[flight.dest];
    cardElements.destFull.textContent = flight.dest;

    // Status Badge
    cardElements.status.textContent = flight.status;
    if (flight.status.toLowerCase() === 'delayed') {
        cardElements.status.className = 'status-badge delayed';
        cardElements.delaySection.classList.remove('hidden');
        cardElements.reason.textContent = flight.reason;
        cardElements.time.textContent = `${flight.delayTime} Min`;
    } else {
        cardElements.status.className = 'status-badge ontime';
        cardElements.delaySection.classList.add('hidden');
    }

    // --- Map Rendering ---
    const startCoord = cityCoords[flight.dep];
    const endCoord = cityCoords[flight.dest];

    if (!startCoord || !endCoord) return;

    // Calculate Duration
    const distanceKm = calculateDistance(startCoord[0], startCoord[1], endCoord[0], endCoord[1]);
    const avgSpeedKmh = 800; // ~500mph
    const durationHoursDec = distanceKm / avgSpeedKmh;
    const hours = Math.floor(durationHoursDec);
    const minutes = Math.floor((durationHoursDec - hours) * 60);
    cardElements.estDuration.textContent = `EST: ${hours}h ${minutes}m`;

    // Clear old layers & background traffic
    clearBackgroundTraffic();
    if (currentPathLayer) map.removeLayer(currentPathLayer);
    if (startMarker) map.removeLayer(startMarker);
    if (endMarker) map.removeLayer(endMarker);
    if (airplaneMarker) map.removeLayer(airplaneMarker);
    if (animationFrameId) cancelAnimationFrame(animationFrameId);

    // Draw Curved Line
    const curvePoints = getCurvePoints(startCoord, endCoord);
    currentPathLayer = L.polyline(curvePoints, {
        color: '#0ea5e9',
        weight: 3,
        opacity: 0.8,
        dashArray: '10, 10'
    }).addTo(map);

    // Create Custom Markers using DivIcon
    const startIcon = L.divIcon({ className: 'custom-pin start-pin', iconSize: [24, 24], iconAnchor: [12, 12] });
    const endIcon = L.divIcon({ className: 'custom-pin end-pin', iconSize: [24, 24], iconAnchor: [12, 12] });

    startMarker = L.marker(startCoord, { icon: startIcon }).addTo(map).bindPopup(`<b>Departure:</b> ${flight.dep}`);
    endMarker = L.marker(endCoord, { icon: endIcon }).addTo(map).bindPopup(`<b>Destination:</b> ${flight.dest}`);

    // Fit map bounds with padding
    const bounds = L.latLngBounds([startCoord, endCoord]);
    // Slight delay to ensure container is fully visible before fitting bounds
    setTimeout(() => {
        map.invalidateSize();
        map.fitBounds(bounds, { padding: [50, 50], animate: true, duration: 1 });

        // Start Airplane Animation
        animatePlane(startCoord, endCoord, 8000); // 8 seconds per flight loop
    }, 300);
}

function handleFlightSearch(e) {
    e.preventDefault();
    const query = searchElements.input.value.trim().toUpperCase();
    if (!query) return;

    const flight = flightsData.find(f => f.flightNo === query);

    if (flight) {
        searchElements.errorAlert.classList.add('hidden');
        searchElements.resultContainer.classList.remove('hidden');
        renderFlight(flight);
    } else {
        searchElements.resultContainer.classList.add('hidden');
        searchElements.errorAlert.classList.remove('hidden');
        // Restore background traffic if search fails to show map activity
        startBackgroundTraffic();
    }
}

// Handle Search Clear
searchElements.input.addEventListener('input', (e) => {
    if (e.target.value === '') {
        searchElements.resultContainer.classList.add('hidden');
        searchElements.errorAlert.classList.add('hidden');
        startBackgroundTraffic();
        // Reset view back to full map
        if (map) map.setView([20.5937, 78.9629], 4);
    }
});

// --- Event Listeners ---
searchElements.form.addEventListener('submit', handleFlightSearch);
