// ==========================================
// MALEA BY PF — ADMIN PANEL
// Firestore REST API + Cloudinary + Bulk Import
// ==========================================

const PROJECT_ID = "malea-by-pf";
const API_KEY = "AIzaSyCo6oYU8RpConNDMzBUs8CQyIfG2gm0kic";
const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/dresses`;
const RESERVATIONS_URL =
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/reservations`;
let dresses = [];

// DOM ELEMENTS
const inventoryGrid = document.getElementById("inventoryGrid");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const categoryFilter = document.getElementById("categoryFilter");
const availabilityFilter = document.getElementById("availabilityFilter");

const dressModal = document.getElementById("dressModal");
const dressDetailsModal = document.getElementById("dressDetailsModal");
const dressDetailsContent = document.getElementById("dressDetailsContent");
const detailsEditButton = document.getElementById("detailsEditButton");
const detailsReserveButton = document.getElementById("detailsReserveButton");

let activeDressDetailsId = null;
const dressForm = document.getElementById("dressForm");
const dressId = document.getElementById("dressId");
const dressName = document.getElementById("dressName");
const dressCategory = document.getElementById("dressCategory");
const dressSize = document.getElementById("dressSize");
const dressPrice = document.getElementById("dressPrice");
const dressAvailability = document.getElementById("dressAvailability");
const dressColor = document.getElementById("dressColor");
const dressNotes = document.getElementById("dressNotes");
const dressImage = document.getElementById("dressImage");
const dressImagePreview = document.getElementById("dressImagePreview");
const saveDressButton = document.getElementById("saveDressButton");

// CLOUDINARY
const CLOUDINARY_CLOUD_NAME = "ln9ooopo";
const CLOUDINARY_UPLOAD_PRESET = "malea_dress_upload";
const CLOUDINARY_UPLOAD_URL =
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

const MAX_DRESS_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_DRESS_IMAGE_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp"
];
let currentDressImageUrl = "";
let currentDressImagePublicId = "";
let currentDressPhotos = [];

const MAX_DRESS_PHOTOS = 10;

const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");

const navItems = [...document.querySelectorAll(".nav-item[data-section]")];
const pageSections = [...document.querySelectorAll(".section[id]")];

const pageTitles = {
    dashboard: ["Dashboard", "A quick overview of your rental business."],
    inventory: ["Dress Inventory", "Manage your dresses and rental availability."],
    reservations: ["Reservations", "Manage customer reservations."],
    customers: ["Customers", "Manage customer records."],
    calendar: ["Rental Calendar", "View your rental schedule."],
    payments: ["Payments", "Track rental payments and balances."],
    reports: ["Reports", "View inventory and rental reports."],
    settings: ["Settings", "Manage your admin settings."]
};


// ==========================================
// FIRESTORE HELPERS
// ==========================================

function firestoreValue(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
        return { doubleValue: value };
    }

    return { stringValue: String(value ?? "") };
}

function convertFirestoreDocument(document) {
    const fields = document.fields || {};

    const imageUrl =
        fields.imageUrl?.stringValue ||
        fields.photoUrl?.stringValue ||
        fields.imageURL?.stringValue ||
        "";

    const imagePublicId =
        fields.imagePublicId?.stringValue || "";

    const storedPhotos = fields.photos?.arrayValue?.values || [];

    const photos = storedPhotos
        .map(item => {
            const photoFields = item.mapValue?.fields || {};

            return {
                url: photoFields.url?.stringValue || "",
                publicId: photoFields.publicId?.stringValue || ""
            };
        })
        .filter(photo => photo.url);

    // Support existing dresses that only have one image.
    if (!photos.length && imageUrl) {
        photos.push({
            url: imageUrl,
            publicId: imagePublicId
        });
    }

    return {
        id: document.name
            ? document.name.split("/").pop()
            : "",

        name: fields.name?.stringValue || "",
        category: fields.category?.stringValue || "",
        size: fields.size?.stringValue || "",

        price: Number(
            fields.price?.doubleValue ??
            fields.price?.integerValue ??
            0
        ),

        availability:
            fields.availability?.stringValue || "Available",

        enabled: fields.enabled?.booleanValue !== false,

        color: fields.color?.stringValue || "",
        notes: fields.notes?.stringValue || "",

        imageUrl,
        imagePublicId,
        photos,

        createdAt: fields.createdAt?.stringValue || "",
        updatedAt: fields.updatedAt?.stringValue || ""
    };
}


// ==========================================
// LOAD DRESSES
// ==========================================

async function loadDresses() {
    try {
        const response = await fetch(`${FIRESTORE_URL}?key=${API_KEY}`);

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        const data = await response.json();

        dresses = (data.documents || []).map(convertFirestoreDocument);
        updateCategorySuggestions();
        updateCategorySuggestions();
        renderInventory();
        updateDashboardStats();
        renderDashboardRecent();

        console.log("Dresses loaded:", dresses);

    } catch (error) {
        console.error("Firestore load error:", error);
        showError(
            "Unable to load the dress inventory.\n\n" + error.message
        );
    }
}


// ==========================================
// CATEGORY AUTOCOMPLETE
// ==========================================

function updateCategorySuggestions() {
    const suggestions = document.getElementById("categorySuggestions");

    if (!suggestions) return;

    const uniqueCategories = new Map();

    dresses.forEach(dress => {
        const category = String(dress.category || "").trim();

        if (!category) return;

        const key = category.toLocaleLowerCase();

        if (!uniqueCategories.has(key)) {
            uniqueCategories.set(key, category);
        }
    });

    suggestions.replaceChildren();

    [...uniqueCategories.values()]
        .sort((a, b) => a.localeCompare(b))
        .forEach(category => {
            const option = document.createElement("option");
            option.value = category;
            suggestions.appendChild(option);
        });
}


// ==========================================
// INVENTORY RENDERING
// ==========================================



function populateCategoryFilter() {
    if (!categoryFilter) return;

    const selectedCategory = categoryFilter.value;

    const categories = [
        ...new Map(
            dresses
                .map(dress => String(dress.category || "").trim())
                .filter(Boolean)
                .map(category => [category.toLowerCase(), category])
        ).values()
    ].sort((a, b) => a.localeCompare(b));

    categoryFilter.innerHTML = `
        <option value="">All Categories</option>
    `;

    categories.forEach(category => {
        const option = document.createElement("option");
        option.value = category;
        option.textContent = category;
        categoryFilter.appendChild(option);
    });

    if (categories.some(
        category => category.toLowerCase() === selectedCategory.toLowerCase()
    )) {
        categoryFilter.value = selectedCategory;
    }
}


function renderInventory() {
    if (!inventoryGrid) return;

    populateCategoryFilter();

    const searchTerm = (searchInput?.value || "").toLowerCase().trim();
    const selectedCategory = categoryFilter?.value || "";
    const selectedAvailability = (availabilityFilter?.value || "").toLowerCase();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Convert dates to local date-only values.
    const parseDate = value => {
        if (!value) return null;

        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return null;

        date.setHours(0, 0, 0, 0);
        return date;
    };

    const addDays = (date, days) => {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    };

    // Get reservation records belonging to a dress.
    const getDressReservations = dress => {
        return (reservations || []).filter(reservation =>
            String(reservation.dressId) === String(dress.id) &&
            !["rejected", "cancelled", "canceled"].includes(
                (reservation.status || "").toLowerCase()
            )
        );
    };

    // Determine the actual inventory status.
    const getDressStatus = dress => {
        if (dress.enabled === false) return "Disabled";

        const savedAvailability = (dress.availability || "").toLowerCase();

        if (savedAvailability === "maintenance") return "Maintenance";

        const dressReservations = getDressReservations(dress);

        const rentedReservation = dressReservations.find(reservation => {
            const status = (reservation.status || "").toLowerCase();

            if (status === "rented") return true;

            const pickup = parseDate(reservation.pickupDate);
            const returned = parseDate(reservation.returnDate);

            return status === "confirmed" &&
                pickup &&
                returned &&
                today >= pickup &&
                today <= returned;
        });

        if (rentedReservation) return "Rented";

        const reservedReservation = dressReservations.find(reservation => {
            const status = (reservation.status || "").toLowerCase();

            if (!["pending", "confirmed"].includes(status)) return false;

            const pickup = parseDate(reservation.pickupDate);
            const returned = parseDate(reservation.returnDate);

            if (!pickup || !returned) return false;

            const blockedStart = addDays(pickup, -2);
            const blockedEnd = addDays(returned, 1);

            return today >= blockedStart && today <= blockedEnd;
        });

        if (reservedReservation) return "Reserved";

        // Check whether a future reservation already blocks availability.
        const hasUpcomingReservation = dressReservations.some(reservation => {
            const status = (reservation.status || "").toLowerCase();

            if (!["pending", "confirmed"].includes(status)) return false;

            const pickup = parseDate(reservation.pickupDate);
            const returned = parseDate(reservation.returnDate);

            if (!pickup || !returned) return false;

            const blockedStart = addDays(pickup, -2);
            const blockedEnd = addDays(returned, 1);

            return today <= blockedEnd && blockedStart > today;
        });

        if (hasUpcomingReservation) return "Reserved";

        return "Available";
    };

    const filteredDresses = dresses.filter(dress => {
        const actualStatus = getDressStatus(dress);

        const matchesSearch = !searchTerm ||
            (dress.name || "").toLowerCase().includes(searchTerm) ||
            (dress.category || "").toLowerCase().includes(searchTerm) ||
            (dress.color || "").toLowerCase().includes(searchTerm);

        const matchesCategory =
            !selectedCategory ||
            selectedCategory === "all" ||
            dress.category === selectedCategory;

        const matchesAvailability =
            !selectedAvailability ||
            selectedAvailability === "all" ||
            actualStatus.toLowerCase() === selectedAvailability;

        return matchesSearch && matchesCategory && matchesAvailability;
    });

    inventoryGrid.innerHTML = "";

    // Dynamic empty-state messages.
    if (emptyState) {
        emptyState.style.display = filteredDresses.length ? "none" : "block";

        const emptyMessages = {
            reserved: "No Reserved Dress",
            rented: "No dress rented",
            maintenance: "No dress for maintenance",
            disabled: "No disabled dress",
            available: "No available dress"
        };

        const message = emptyMessages[selectedAvailability] ||
            (selectedCategory
                ? "No dresses found in this category"
                : "No dresses added yet");

        const heading = emptyState.querySelector("h3");
        const description = emptyState.querySelector("p");

        if (heading) heading.textContent = message;

        if (description) {
            description.textContent = filteredDresses.length
                ? ""
                : selectedAvailability === "all" || !selectedAvailability
                    ? "Add your first dress to start building your inventory."
                    : "There are currently no dresses matching this filter.";
        }

        const addButton = emptyState.querySelector("button");

        if (addButton) {
            addButton.style.display =
                !selectedAvailability || selectedAvailability === "all"
                    ? ""
                    : "none";
        }
    }

    filteredDresses.forEach(dress => {
        const actualStatus = getDressStatus(dress);
        const isEnabled = dress.enabled !== false;

        const card = document.createElement("article");

        card.className = `dress-card ${!isEnabled ? "dress-disabled" : ""}`;

        card.dataset.dressDetails = dress.id;
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        card.setAttribute(
            "aria-label",
            `View details for ${dress.name}`
        );

        const safeImageUrl = getSafeImageUrl(dress.imageUrl);

        card.innerHTML = `
            ${safeImageUrl ? `
                <div class="dress-card-image">
                    <img
                        src="${escapeHTML(safeImageUrl)}"
                        alt="${escapeHTML(dress.name || "Dress photo")}"
                        loading="lazy">
                </div>
            ` : `
                <div class="dress-card-image-placeholder">
                    No dress photo
                </div>
            `}

            <div class="dress-card-content">
                <h3 class="inventory-dress-name">
                    ${escapeHTML(dress.name || "Unnamed Dress")}
                    (${escapeHTML(dress.size || "N/A")})
                </h3>

                <p class="inventory-dress-price">
                    ₱${Number(dress.price || 0).toLocaleString("en-PH")}
                </p>

                ${actualStatus !== "Available" ? `
                    <span class="availability-badge ${actualStatus.toLowerCase()
                }">
                        ${escapeHTML(actualStatus)}
                    </span>
                ` : ""}
            </div>
        `;

        inventoryGrid.appendChild(card);
    });
}









// ==========================================
// DASHBOARD RECENT INVENTORY
// ==========================================

function renderDashboardRecent() {
    const container = document.getElementById("dashboardRecent");

    if (!container) return;

    const recent = [...dresses].slice(-5).reverse();

    if (!recent.length) {
        container.innerHTML =
            '<p class="muted">No dresses added yet.</p>';
        return;
    }

    container.innerHTML = recent.map(dress => `
        <div class="recent-row">
            <strong>${escapeHTML(dress.name || "Unnamed Dress")}</strong>
            <span>${escapeHTML(dress.availability || "Available")}</span>
        </div>
    `).join("");
}


// ==========================================
// DASHBOARD STATISTICS
// ==========================================


function updateDashboardStats() {
    const setText = (id, value) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    const reservedDressIds = new Set();
    const rentedDressIds = new Set();

    reservations.forEach(reservation => {
        const status = String(reservation.status || "").toLowerCase();
        const dressId = String(reservation.dressId || "");

        if (!dressId) return;

        // Only Pending and Confirmed reservations block inventory.
        if (!["pending", "confirmed"].includes(status)) return;

        const pickupDate = String(reservation.pickupDate || "");
        const returnDate = String(reservation.returnDate || "");

        if (!pickupDate || !returnDate) return;

        // Currently rented: confirmed reservation within rental dates.
        if (
            status === "confirmed" &&
            todayString >= pickupDate &&
            todayString <= returnDate
        ) {
            rentedDressIds.add(dressId);
            return;
        }

        // Upcoming reservations count as Reserved.
        if (pickupDate > todayString) {
            reservedDressIds.add(dressId);
        }
    });

    // A dress currently rented should not also count as reserved.
    rentedDressIds.forEach(id => reservedDressIds.delete(id));

    setText("statTotal", dresses.length);

    setText(
        "statAvailable",
        dresses.filter(d => d.availability === "Available").length
    );

    setText("statReserved", reservedDressIds.size);
    setText("statRented", rentedDressIds.size);
}


// ==========================================
// SAFE IMAGE URL
// ==========================================

function getSafeImageUrl(url) {
    if (!url) return "";

    try {
        const parsed = new URL(url);

        if (parsed.protocol !== "https:") return "";

        return parsed.href;
    } catch {
        return "";
    }
}


// ==========================================
// CLOUDINARY IMAGE UPLOAD
// ==========================================

async function uploadDressImage(file) {
    if (!file) return null;

    if (!ALLOWED_DRESS_IMAGE_TYPES.includes(file.type)) {
        throw new Error("Please upload JPG, PNG, or WEBP images only.");
    }

    if (file.size > MAX_DRESS_IMAGE_SIZE) {
        throw new Error("Image must not exceed 5 MB.");
    }

    const formData = new FormData();

    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("folder", "malea-dresses");

    const response = await fetch(CLOUDINARY_UPLOAD_URL, {
        method: "POST",
        body: formData
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.error?.message || "Cloudinary upload failed."
        );
    }

    return {
        url: result.secure_url,
        publicId: result.public_id
    };
}

// ==========================================
// MULTIPLE IMAGE PREVIEW
// ==========================================

function clearImagePreviewUrl() {
    currentDressPhotos.forEach(photo => {
        if (photo.file && photo.previewUrl) {
            URL.revokeObjectURL(photo.previewUrl);
        }
    });
}

function renderImagePreviews() {
    if (!dressImagePreview) return;

    dressImagePreview.innerHTML = "";

    if (!currentDressPhotos.length) {
        dressImagePreview.innerHTML =
            "<span>Select photos to preview them here.</span>";
        return;
    }

    currentDressPhotos.forEach((photo, index) => {
        const item = document.createElement("div");
        item.className = "dress-photo-item";

        const image = document.createElement("img");
        image.src = photo.previewUrl || photo.url;
        image.alt = `Dress photo ${index + 1}`;

        // TOP-RIGHT DELETE BUTTON
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "photo-delete-button";
        deleteButton.dataset.photoRemove = index;
        deleteButton.title = "Delete photo";
        deleteButton.setAttribute("aria-label", "Delete photo");

        deleteButton.textContent = "🗑";

        // PHOTO LABEL AND REORDER CONTROLS
        const controls = document.createElement("div");
        controls.className = "dress-photo-controls";

        const number = document.createElement("span");
        number.textContent =
            index === 0 ? "MAIN PHOTO" : `PHOTO ${index + 1}`;

        const actions = document.createElement("div");

        const up = document.createElement("button");
        up.type = "button";
        up.textContent = "↑";
        up.disabled = index === 0;
        up.dataset.photoUp = index;

        const down = document.createElement("button");
        down.type = "button";
        down.textContent = "↓";
        down.disabled = index === currentDressPhotos.length - 1;
        down.dataset.photoDown = index;

        actions.append(up, down);
        controls.append(number, actions);

        item.append(image, deleteButton, controls);
        dressImagePreview.appendChild(item);
    });
}

if (dressImage) {
    dressImage.addEventListener("change", () => {
        const selectedFiles = [...(dressImage.files || [])];

        if (
            currentDressPhotos.length + selectedFiles.length >
            MAX_DRESS_PHOTOS
        ) {
            showError("You can upload a maximum of 10 photos per dress.");
            dressImage.value = "";
            return;
        }

        for (const file of selectedFiles) {
            if (!ALLOWED_DRESS_IMAGE_TYPES.includes(file.type)) {
                showError("Please select JPG, PNG, or WEBP images only.");
                dressImage.value = "";
                return;
            }

            if (file.size > MAX_DRESS_IMAGE_SIZE) {
                showError("Each image must not exceed 5 MB.");
                dressImage.value = "";
                return;
            }
        }

        selectedFiles.forEach(file => {
            currentDressPhotos.push({
                url: "",
                publicId: "",
                file,
                previewUrl: URL.createObjectURL(file)
            });
        });

        dressImage.value = "";
        renderImagePreviews();
    });
}

if (dressImagePreview) {
    dressImagePreview.addEventListener("click", event => {

        // DELETE INDIVIDUAL PHOTO
        const removeButton = event.target.closest("[data-photo-remove]");

        if (removeButton) {
            const removeIndex = Number(removeButton.dataset.photoRemove);

            if (
                !Number.isInteger(removeIndex) ||
                removeIndex < 0 ||
                removeIndex >= currentDressPhotos.length
            ) {
                return;
            }

            const removed = currentDressPhotos.splice(removeIndex, 1)[0];

            if (removed.file && removed.previewUrl) {
                URL.revokeObjectURL(removed.previewUrl);
            }

            currentDressImageUrl = currentDressPhotos[0]?.url || "";
            currentDressImagePublicId =
                currentDressPhotos[0]?.publicId || "";

            renderImagePreviews();
            return;
        }

        // MOVE PHOTO UP OR DOWN
        const upIndex = event.target.dataset.photoUp;
        const downIndex = event.target.dataset.photoDown;

        let index = -1;

        if (upIndex !== undefined) {
            index = Number(upIndex) - 1;
        } else if (downIndex !== undefined) {
            index = Number(downIndex) + 1;
        }

        if (index >= 0 && index < currentDressPhotos.length) {
            const clickedIndex = upIndex !== undefined
                ? Number(upIndex)
                : Number(downIndex);

            [
                currentDressPhotos[clickedIndex],
                currentDressPhotos[index]
            ] = [
                    currentDressPhotos[index],
                    currentDressPhotos[clickedIndex]
                ];

            renderImagePreviews();
        }
    });
}

// ==========================================
// OPEN ADD DRESS MODAL
// ==========================================
function openAddDressModal() {
    if (!dressForm || !dressModal) return;

    clearImagePreviewUrl();
    currentDressPhotos = [];

    dressForm.reset();

    dressId.value = "";
    currentDressImageUrl = "";
    currentDressImagePublicId = "";

    renderImagePreviews();

    const title = document.getElementById("modalTitle");

    if (title) title.textContent = "Add Dress";

    dressModal.classList.add("active");
    dressModal.setAttribute("aria-hidden", "false");
}


// ==========================================
// CLOSE DRESS MODAL
// ==========================================

function closeDressModal() {
    if (!dressModal) return;

    clearImagePreviewUrl();
    currentDressPhotos = [];

    if (dressImage) dressImage.value = "";

    dressModal.classList.remove("active");
    dressModal.setAttribute("aria-hidden", "true");
}


// ==========================================
// EDIT DRESS
// ==========================================
// ==========================================
// DRESS DETAILS MODAL
// ==========================================


function openDressDetails(id) {
    const dress = dresses.find(item => String(item.id) === String(id));

    if (!dress || !dressDetailsModal || !dressDetailsContent) {
        showError("Dress details could not be loaded.");
        return;
    }

    activeDressDetailsId = dress.id;

    // Check whether the dress is enabled.
    const isEnabled = dress.enabled !== false;

    // Support the current multi-photo structure and older image records.
    const storedPhotos = Array.isArray(dress.photos) && dress.photos.length
        ? dress.photos
        : dress.imageUrl
            ? [{ url: dress.imageUrl }]
            : [];

    const photos = storedPhotos
        .map(photo => getSafeImageUrl(
            typeof photo === "string" ? photo : photo?.url
        ))
        .filter(Boolean);

    const safeName = escapeHTML(dress.name || "Unnamed Dress");

    // Disabled status takes priority over availability.
    const availability = isEnabled
        ? dress.availability || "Available"
        : "Disabled";

    // Update Enable/Disable button.
    const toggleButton = document.getElementById("detailsToggleButton");

    if (toggleButton) {
        toggleButton.textContent = isEnabled ? "Disable Dress" : "Enable Dress";
        toggleButton.classList.toggle("enable-dress-btn", !isEnabled);
        toggleButton.classList.toggle("disable-dress-btn", isEnabled);
    }

    // Disable reservation button when the dress is disabled.
    const detailsReserveButton = document.getElementById("detailsReserveButton");

    if (detailsReserveButton) {
        detailsReserveButton.disabled = !isEnabled;
        detailsReserveButton.textContent = isEnabled
            ? "Reserve Dress"
            : "Disabled";
    }

    const notes = String(dress.notes || "").trim();

    dressDetailsContent.innerHTML = `
        <div class="dress-details-layout">

            <!-- PHOTO GALLERY -->
            <div class="dress-details-gallery">

                <div class="dress-gallery-viewport" id="dressGalleryViewport">

                    <div class="dress-gallery-track" id="dressGalleryTrack">
                        ${photos.length
            ? photos.map((photo, index) => `
                                    <div class="dress-gallery-slide">
                                        <img
                                            src="${escapeHTML(photo)}"
                                            alt="${safeName} - Photo ${index + 1}"
                                            draggable="false">
                                    </div>
                                `).join("")
            : `
                                    <div class="dress-gallery-empty">
                                        No dress photos available
                                    </div>
                                `
        }
                    </div>

                </div>

                ${photos.length > 1
            ? `
                            <button
                                type="button"
                                class="dress-gallery-arrow prev"
                                id="dressGalleryPrev"
                                aria-label="Previous photo">
                                ‹
                            </button>

                            <button
                                type="button"
                                class="dress-gallery-arrow next"
                                id="dressGalleryNext"
                                aria-label="Next photo">
                                ›
                            </button>

                            <div class="dress-gallery-indicators" id="dressGalleryIndicators">
                                ${photos.map((photo, index) => `
                                    <button
                                        type="button"
                                        class="dress-gallery-dot ${index === 0 ? "active" : ""}"
                                        data-gallery-index="${index}"
                                        aria-label="View photo ${index + 1}">
                                    </button>
                                `).join("")}
                            </div>

                            <span class="dress-gallery-counter" id="dressGalleryCounter">
                                1 / ${photos.length}
                            </span>
                        `
            : ""
        }

            </div>

            <!-- DRESS INFORMATION -->
            <div class="dress-details-information">

                <div class="dress-details-title">
                    <div>
                        <span class="dress-details-eyebrow">DRESS COLLECTION</span>
                        <h3>${safeName}</h3>
                    </div>

                    <span class="dress-details-status ${escapeHTML(
            availability.toLowerCase().replace(/[^a-z0-9-]/g, "")
        )}">
                        ${escapeHTML(availability)}
                    </span>
                </div>

                <div class="dress-details-price">
                    <span>Rental Price</span>
                    <strong>
                        ₱${Number(dress.price || 0).toLocaleString("en-PH")}
                    </strong>
                </div>

                <div class="dress-details-section">
                    <h4>Dress Information</h4>

                    <div class="dress-details-info-grid">

                        <div class="dress-info-item">
                            <span>Category</span>
                            <strong>${escapeHTML(dress.category || "—")}</strong>
                        </div>

                        <div class="dress-info-item">
                            <span>Size</span>
                            <strong>${escapeHTML(dress.size || "—")}</strong>
                        </div>

                        <div class="dress-info-item">
                            <span>Color</span>
                            <strong>${escapeHTML(dress.color || "—")}</strong>
                        </div>

                        <div class="dress-info-item">
                            <span>Availability</span>
                            <strong>${escapeHTML(availability)}</strong>
                        </div>

                    </div>
                </div>

                <div class="dress-details-section dress-description">
                    <h4>Measurements & Description</h4>

                    <p>
                        ${notes
            ? escapeHTML(notes).replace(/\n/g, "<br>")
            : "No additional measurements or description provided."
        }
                    </p>
                </div>

            </div>

        </div>
    `;

    dressDetailsModal.classList.add("active");
    dressDetailsModal.setAttribute("aria-hidden", "false");

    // ======================================
    // SWIPEABLE GALLERY CONTROLS
    // ======================================

    if (photos.length > 1) {
        const track = document.getElementById("dressGalleryTrack");
        const indicators = document.getElementById("dressGalleryIndicators");
        const counter = document.getElementById("dressGalleryCounter");

        let currentIndex = 0;

        const goToPhoto = index => {
            currentIndex = Math.max(
                0,
                Math.min(index, photos.length - 1)
            );

            track.children[currentIndex].scrollIntoView({
                behavior: "smooth",
                block: "nearest",
                inline: "start"
            });

            indicators.querySelectorAll(".dress-gallery-dot")
                .forEach((dot, dotIndex) => {
                    dot.classList.toggle(
                        "active",
                        dotIndex === currentIndex
                    );
                });

            counter.textContent = `${currentIndex + 1} / ${photos.length}`;
        };

        document.getElementById("dressGalleryPrev")
            ?.addEventListener("click", () => {
                goToPhoto(currentIndex - 1);
            });

        document.getElementById("dressGalleryNext")
            ?.addEventListener("click", () => {
                goToPhoto(currentIndex + 1);
            });

        indicators.addEventListener("click", event => {
            const dot = event.target.closest("[data-gallery-index]");

            if (!dot) return;

            goToPhoto(Number(dot.dataset.galleryIndex));
        });

        // Keep indicators synchronized with touch swiping.
        let scrollTimeout;

        track.addEventListener("scroll", () => {
            clearTimeout(scrollTimeout);

            scrollTimeout = setTimeout(() => {
                const slideWidth = track.clientWidth;

                if (!slideWidth) return;

                const index = Math.round(
                    track.scrollLeft / slideWidth
                );

                if (index !== currentIndex) {
                    currentIndex = index;

                    indicators.querySelectorAll(".dress-gallery-dot")
                        .forEach((dot, dotIndex) => {
                            dot.classList.toggle(
                                "active",
                                dotIndex === currentIndex
                            );
                        });

                    counter.textContent =
                        `${currentIndex + 1} / ${photos.length}`;
                }
            }, 80);
        }, { passive: true });
    }
}



function closeDressDetails() {
    if (!dressDetailsModal) return;

    dressDetailsModal.classList.remove("active");
    dressDetailsModal.setAttribute("aria-hidden", "true");

    activeDressDetailsId = null;
}


// EDIT BUTTON
detailsEditButton?.addEventListener("click", () => {
    if (!activeDressDetailsId) return;

    const id = activeDressDetailsId;

    closeDressDetails();
    editDress(id);
});

//enabled/disable button
detailsToggleButton?.addEventListener("click", () => {
    if (!activeDressDetailsId) return;

    toggleDressEnabled(activeDressDetailsId);
});

// RESERVE BUTTON

detailsReserveButton?.addEventListener("click", () => {
    if (!activeDressDetailsId) return;

    const dress = dresses.find(
        item => String(item.id) === String(activeDressDetailsId)
    );

    if (!dress || dress.enabled === false) return;

    const id = activeDressDetailsId;

    closeDressDetails();
    openReserveDressModal(id);
});
// ENABLE / DISABLE DRESS BUTTON
document.getElementById("detailsToggleButton")
    ?.addEventListener("click", () => {
        if (!activeDressDetailsId) return;

        toggleDressEnabled(activeDressDetailsId);
    });

// CLOSE BUTTON AND BACKDROP
document.querySelectorAll("[data-close-dress-details]").forEach(button => {
    button.addEventListener("click", closeDressDetails);
});
function editDress(id) {
    const dress = dresses.find(item => String(item.id) === String(id));

    if (!dress) {
        console.error("Dress not found:", id, dresses);
        showError("Dress record not found.");
        return;
    }

    // Populate dress information
    dressId.value = dress.id;
    dressName.value = dress.name || "";
    dressCategory.value = dress.category || "";
    dressSize.value = dress.size || "";
    dressPrice.value = dress.price ?? "";
    dressAvailability.value = dress.availability || "Available";
    dressColor.value = dress.color || "";
    dressNotes.value = dress.notes || "";

    // Reset existing image previews
    clearImagePreviewUrl();

    // Load existing photos
    currentDressPhotos = (dress.photos || [])
        .map(photo => ({
            url: photo.url,
            publicId: photo.publicId || "",
            file: null,
            previewUrl: ""
        }));

    // Backward compatibility for older dresses
    if (!currentDressPhotos.length && dress.imageUrl) {
        currentDressPhotos = [{
            url: dress.imageUrl,
            publicId: dress.imagePublicId || "",
            file: null,
            previewUrl: ""
        }];
    }

    currentDressImageUrl = currentDressPhotos[0]?.url || "";
    currentDressImagePublicId = currentDressPhotos[0]?.publicId || "";

    if (dressImage) {
        dressImage.value = "";
    }

    renderImagePreviews();

    const title = document.getElementById("modalTitle");

    if (title) {
        title.textContent = "Edit Dress";
    }

    dressModal.classList.add("active");
    dressModal.setAttribute("aria-hidden", "false");
}


// ==========================================
// DELETE DRESS
// ==========================================

async function toggleDressEnabled(id) {
    const dress = dresses.find(item => String(item.id) === String(id));
    if (!dress) return;

    const newEnabledState = dress.enabled === false;
    const action = newEnabledState ? "enable" : "disable";

    if (!confirm(`Are you sure you want to ${action} "${dress.name}"?`)) {
        return;
    }

    try {
        const response = await fetch(
            `${FIRESTORE_URL}/${encodeURIComponent(id)}?key=${API_KEY}&updateMask.fieldPaths=enabled`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    fields: {
                        enabled: {
                            booleanValue: newEnabledState
                        }
                    }
                })
            }
        );

        if (!response.ok) {
            throw new Error(await response.text());
        }

        await loadDresses();
        openDressDetails(id);

        alert(`Dress ${newEnabledState ? "enabled" : "disabled"} successfully.`);
    } catch (error) {
        console.error("Error updating dress status:", error);
        alert("Unable to update dress status. Please try again.");
    }
}
async function toggleDressEnabled(id) {
    const dress = dresses.find(item => String(item.id) === String(id));
    if (!dress) return;

    const newEnabledState = dress.enabled === false;
    const action = newEnabledState ? "enable" : "disable";

    if (!confirm(`Are you sure you want to ${action} "${dress.name}"?`)) {
        return;
    }

    try {
        const response = await fetch(
            `${FIRESTORE_URL}/${encodeURIComponent(id)}?key=${API_KEY}&updateMask.fieldPaths=enabled`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    fields: {
                        enabled: {
                            booleanValue: newEnabledState
                        }
                    }
                })
            }
        );

        if (!response.ok) {
            throw new Error(await response.text());
        }

        await loadDresses();
        openDressDetails(id);

        alert(`Dress ${newEnabledState ? "enabled" : "disabled"} successfully.`);
    } catch (error) {
        console.error("Error updating dress status:", error);
        alert("Unable to update dress status. Please try again.");
    }
}
/* async function removeDress(id) {
    const dress = dresses.find(item => item.id === id);

    if (!dress) return;

    const confirmed = confirm(
        `Are you sure you want to delete "${dress.name}"?`
    );

    if (!confirmed) return;

    try {
        const response = await fetch(
            `${FIRESTORE_URL}/${encodeURIComponent(id)}?key=${API_KEY}`,
            { method: "DELETE" }
        );

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        alert("Dress deleted successfully.");

        await loadDresses();

    } catch (error) {
        console.error("Delete error:", error);
        showError("Unable to delete dress.\n\n" + error.message);
    }
} */


// ==========================================
// SAVE DRESS
// ==========================================
function firestorePhotosValue(photos) {
    return {
        arrayValue: {
            values: photos.map(photo => ({
                mapValue: {
                    fields: {
                        url: firestoreValue(photo.url),
                        publicId: firestoreValue(photo.publicId)
                    }
                }
            }))
        }
    };
}
async function saveDress(event) {
    event.preventDefault();

    const editingId = dressId.value.trim();

    const name = dressName.value.trim();
    const category = dressCategory.value.trim();
    const size = dressSize.value.trim();
    const price = Number(dressPrice.value || 0);
    const availability = dressAvailability.value;
    const color = dressColor.value.trim();
    const notes = dressNotes.value.trim();

    if (!name || !category) {
        showError("Please enter the dress name and category.");
        return;
    }

    if (!Number.isFinite(price) || price < 0) {
        showError("Please enter a valid rental price.");
        return;
    }

    if (
        currentDressPhotos.length === 0 ||
        currentDressPhotos.length > MAX_DRESS_PHOTOS
    ) {
        showError("Please provide 1 to 10 dress photos.");
        return;
    }

    if (saveDressButton) {
        saveDressButton.disabled = true;
        saveDressButton.textContent = "Uploading photos...";
    }

    try {
        const uploadedPhotos = [];

        for (let i = 0; i < currentDressPhotos.length; i++) {
            const photo = currentDressPhotos[i];

            let uploadedPhoto;

            if (photo.file) {
                uploadedPhoto = await uploadDressImage(photo.file);
            } else {
                uploadedPhoto = {
                    url: photo.url,
                    publicId: photo.publicId || ""
                };
            }

            if (!uploadedPhoto.url) {
                throw new Error(`Photo ${i + 1} could not be uploaded.`);
            }

            uploadedPhotos.push({
                url: uploadedPhoto.url,
                publicId: uploadedPhoto.publicId
            });

            if (saveDressButton) {
                saveDressButton.textContent =
                    `Uploading ${i + 1}/${currentDressPhotos.length}...`;
            }
        }

        // First photo is the main inventory image.
        const imageUrl = uploadedPhotos[0].url;
        const imagePublicId = uploadedPhotos[0].publicId;

        const now = new Date().toISOString();

        const fields = {
            name: firestoreValue(name),
            category: firestoreValue(category),
            size: firestoreValue(size),
            price: firestoreValue(price),
            availability: firestoreValue(availability),
            color: firestoreValue(color),
            notes: firestoreValue(notes),

            imageUrl: firestoreValue(imageUrl),
            imagePublicId: firestoreValue(imagePublicId),

            photos: firestorePhotosValue(uploadedPhotos),

            updatedAt: firestoreValue(now)
        };

        let response;

        if (editingId) {
            const updateFields = [
                "name",
                "category",
                "size",
                "price",
                "availability",
                "color",
                "notes",
                "imageUrl",
                "imagePublicId",
                "photos",
                "updatedAt"
            ];

            const updateMask = updateFields
                .map(field =>
                    `updateMask.fieldPaths=${encodeURIComponent(field)}`
                )
                .join("&");

            response = await fetch(
                `${FIRESTORE_URL}/${encodeURIComponent(editingId)}?key=${API_KEY}&${updateMask}`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ fields })
                }
            );

        } else {
            fields.createdAt = firestoreValue(now);

            response = await fetch(
                `${FIRESTORE_URL}?key=${API_KEY}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ fields })
                }
            );
        }

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        alert(
            editingId
                ? "Dress and photos updated successfully."
                : "Dress and photos added successfully."
        );

        closeDressModal();
        await loadDresses();

    } catch (error) {
        console.error("Save error:", error);

        showError(
            "Unable to save the dress.\n\n" + error.message
        );

    } finally {
        if (saveDressButton) {
            saveDressButton.disabled = false;
            saveDressButton.textContent = "Save Dress";
        }
    }
}


// ==========================================
// BULK IMPORT ELEMENTS
// ==========================================

const bulkImportModal = document.getElementById("bulkImportModal");
const openBulkImportButton = document.getElementById("openBulkImport");
const bulkImportFile = document.getElementById("bulkImportFile");
const bulkImportStatus = document.getElementById("bulkImportStatus");
const bulkImportPreview = document.getElementById("bulkImportPreview");
const confirmBulkImportButton = document.getElementById("confirmBulkImport");

let bulkImportRows = [];

const LAST_IMPORT_STORAGE_KEY = "malea_last_bulk_import_ids";

let lastImportedDressIds = [];

function loadLastImportHistory() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(LAST_IMPORT_STORAGE_KEY) || "{}"
        );

        lastImportedDressIds = Array.isArray(saved.ids)
            ? saved.ids
            : [];

        lastImportTimestamp = saved.importedAt || null;

        if (
            !lastImportedDressIds.length ||
            !lastImportTimestamp ||
            Date.now() - lastImportTimestamp >= 24 * 60 * 60 * 1000
        ) {
            lastImportedDressIds = [];
            lastImportTimestamp = null;
            localStorage.removeItem(LAST_IMPORT_STORAGE_KEY);
        }
    } catch (error) {
        lastImportedDressIds = [];
        lastImportTimestamp = null;
    }

    updateUndoImportButton();
}

function saveLastImportHistory() {
    if (!lastImportedDressIds.length) {
        localStorage.removeItem(LAST_IMPORT_STORAGE_KEY);
        updateUndoImportButton();
        return;
    }

    if (!lastImportTimestamp) {
        lastImportTimestamp = Date.now();
    }

    localStorage.setItem(
        LAST_IMPORT_STORAGE_KEY,
        JSON.stringify({
            ids: lastImportedDressIds,
            importedAt: lastImportTimestamp
        })
    );

    updateUndoImportButton();
}

function updateUndoImportButton() {
    const button = document.getElementById("undoLastImportButton");
    if (!button) return;

    const expired =
        !lastImportTimestamp ||
        Date.now() - lastImportTimestamp >= 24 * 60 * 60 * 1000;

    if (expired) {
        lastImportedDressIds = [];
        lastImportTimestamp = null;
        localStorage.removeItem(LAST_IMPORT_STORAGE_KEY);
    }

    button.disabled = !lastImportedDressIds.length;

    button.textContent = lastImportedDressIds.length
        ? `↶ Undo Last Import (${lastImportedDressIds.length})`
        : "↶ Undo Last Import";
}


// ==========================================
// OPEN / CLOSE BULK IMPORT MODAL
// ==========================================

function openBulkImportModal() {
    if (!bulkImportModal) return;

    bulkImportModal.classList.add("active");
    bulkImportModal.setAttribute("aria-hidden", "false");
}

function closeBulkImportModal() {
    if (!bulkImportModal) return;

    bulkImportModal.classList.remove("active");
    bulkImportModal.setAttribute("aria-hidden", "true");
}


// ==========================================
// BULK IMPORT STATUS
// ==========================================

function setBulkImportStatus(message, type = "") {
    if (!bulkImportStatus) return;

    bulkImportStatus.textContent = message;
    bulkImportStatus.className = "bulk-import-status";

    if (type) {
        bulkImportStatus.classList.add(type);
    }
}


// ==========================================
// NORMALIZE SPREADSHEET HEADERS
// ==========================================
// ==========================================
// NORMALIZE SPREADSHEET HEADERS
// ==========================================

function normalizeHeader(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/₱/g, "php")
        .replace(/[^a-z0-9]/g, "");
}

function cleanCell(value) {
    if (value === null || value === undefined) return "";

    if (typeof value === "object") {
        if (value.text !== undefined) return String(value.text).trim();
        if (value.result !== undefined) return String(value.result).trim();

        if (value.richText) {
            return value.richText
                .map(part => part.text || "")
                .join("")
                .trim();
        }
    }

    return String(value).trim();
}

function parsePrice(value) {
    if (typeof value === "number") return value;

    const cleaned = String(value || "")
        .replace(/[₱,\s]/g, "")
        .replace(/[^\d.-]/g, "");

    if (!cleaned) return 0;

    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
}

function getExcelCell(row, headerMap, possibleHeaders) {
    for (const header of possibleHeaders) {
        const column = headerMap.get(normalizeHeader(header));

        if (column !== undefined) {
            return cleanCell(row.getCell(column).value);
        }
    }

    return "";
}



function getCell(row, possibleHeaders) {
    if (!row) return "";

    for (const header of possibleHeaders) {
        const targetHeader = normalizeHeader(header);

        const matchingKey = Object.keys(row).find(
            key => normalizeHeader(key) === targetHeader
        );

        if (matchingKey !== undefined) {
            return row[matchingKey];
        }
    }

    return "";
}

function convertExcelRow(row, headerMap, rowNumber) {
    const code = getExcelCell(row, headerMap, [
        "Dress Code",
        "Dress Name/Code",
        "Dress Name",
        "Code",
        "SKU"
    ]);

    const category = getExcelCell(
        row, headerMap, ["Category", "Dress Category", "Type"]
    );

    const size = getExcelCell(
        row, headerMap, ["Size", "Size & Fits", "Size and Fits"]
    );

    const bust = getExcelCell(row, headerMap, ["Bust"]);
    const waist = getExcelCell(row, headerMap, ["Waist"]);
    const length = getExcelCell(row, headerMap, ["Length"]);

    const price = parsePrice(
        getExcelCell(row, headerMap, [
            "Price (PHP)", "Price", "Rental Price", "Amount"
        ])
    );

    const duration = getExcelCell(row, headerMap, [
        "Rental Duration (Days)",
        "Rental Duration",
        "Duration"
    ]) || "3";

    const color = getExcelCell(
        row, headerMap, ["Color", "Dress Color"]
    );

    const notes = getExcelCell(
        row, headerMap, ["Notes", "Remarks", "Description"]
    );

    const measurements = [
        bust ? `Bust: ${bust}` : "",
        waist ? `Waist: ${waist}` : "",
        length ? `Length: ${length}` : ""
    ].filter(Boolean).join(" | ");

    return {
        rowNumber,
        code,
        name: code,
        category,
        size,
        price,
        availability: "Available",
        color,
        notes: [
            notes,
            measurements,
            `Rental duration: ${duration} days`
        ].filter(Boolean).join(" | "),
        imageFile: null,
        imageUrl: "",
        imagePublicId: ""
    };
}


// ==========================================
// READ EXCEL AND EXTRACT EMBEDDED PHOTOS
// ==========================================


async function readBulkImportFile(file) {
    if (!file) return;

    if (typeof XLSX === "undefined" || typeof JSZip === "undefined") {
        showError("The spreadsheet libraries did not load. Refresh the page and try again.");
        return;
    }

    const extension = file.name.split(".").pop().toLowerCase();

    if (extension !== "xlsx") {
        showError("Please upload an XLSX workbook.");
        return;
    }

    try {
        setBulkImportStatus("Reading spreadsheet and extracting photos...", "");

        bulkImportPreview.innerHTML = "";
        confirmBulkImportButton.disabled = true;

        const buffer = await file.arrayBuffer();

        // Read spreadsheet data using SheetJS.
        const workbook = XLSX.read(buffer, {
            type: "array",
            cellDates: true
        });

        const firstSheetName = workbook.SheetNames[0];

        if (!firstSheetName) {
            throw new Error("No worksheet was found.");
        }

        const worksheet = workbook.Sheets[firstSheetName];

        const rawRows = XLSX.utils.sheet_to_json(worksheet, {
            defval: "",
            raw: false
        });

        if (!rawRows.length) {
            throw new Error("The spreadsheet contains no data rows.");
        }

        bulkImportRows = rawRows
            .map((row, index) => convertImportRow(row, index))
            .filter(row => row.code);

        if (!bulkImportRows.length) {
            throw new Error("No dress records with a Dress Code were found.");
        }

        // Open XLSX as ZIP to extract embedded photos.
        const zip = await JSZip.loadAsync(buffer);

        const parser = new DOMParser();
        const ns = {
            main: "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
            rel: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
            pkg: "http://schemas.openxmlformats.org/package/2006/relationships",
            drawing: "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
            drawingMain: "http://schemas.openxmlformats.org/drawingml/2006/main"
        };

        function getZipPath(target, baseFolder) {
            if (target.startsWith("/")) {
                return target.replace(/^\/+/, "");
            }

            const parts = baseFolder.split("/").filter(Boolean);

            target.split("/").forEach(part => {
                if (part === "..") {
                    parts.pop();
                } else if (part && part !== ".") {
                    parts.push(part);
                }
            });

            return parts.join("/");
        }

        async function readXml(path) {
            const entry = zip.file(path);

            if (!entry) {
                throw new Error(`Workbook component not found: ${path}`);
            }

            const xml = await entry.async("string");
            return parser.parseFromString(xml, "application/xml");
        }

        // Locate the first worksheet XML.
        const workbookXml = await readXml("xl/workbook.xml");
        const workbookRels = await readXml("xl/_rels/workbook.xml.rels");

        const firstSheet = workbookXml.getElementsByTagNameNS(
            ns.main,
            "sheet"
        )[0];

        if (!firstSheet) {
            throw new Error("The workbook has no worksheet.");
        }

        const sheetRelId = firstSheet.getAttributeNS(ns.rel, "id");

        const sheetRelationship = [
            ...workbookRels.getElementsByTagNameNS(ns.pkg, "Relationship")
        ].find(rel => rel.getAttribute("Id") === sheetRelId);

        if (!sheetRelationship) {
            throw new Error("Unable to locate the worksheet relationship.");
        }

        const sheetPath = getZipPath(
            sheetRelationship.getAttribute("Target"),
            "xl"
        );

        const sheetFolder = sheetPath.substring(
            0,
            sheetPath.lastIndexOf("/")
        );

        const sheetFileName = sheetPath.split("/").pop();

        const sheetRelsPath =
            `${sheetFolder}/_rels/${sheetFileName}.rels`;

        const sheetRelsEntry = zip.file(sheetRelsPath);

        if (sheetRelsEntry) {
            const sheetRelsXml = await readXml(sheetRelsPath);

            const drawingRelationship = [
                ...sheetRelsXml.getElementsByTagNameNS(ns.pkg, "Relationship")
            ].find(rel =>
                (rel.getAttribute("Type") || "").endsWith("/drawing")
            );

            if (drawingRelationship) {
                const drawingPath = getZipPath(
                    drawingRelationship.getAttribute("Target"),
                    sheetFolder
                );

                const drawingFolder = drawingPath.substring(
                    0,
                    drawingPath.lastIndexOf("/")
                );

                const drawingFileName = drawingPath.split("/").pop();

                const drawingRelsPath =
                    `${drawingFolder}/_rels/${drawingFileName}.rels`;

                const drawingXml = await readXml(drawingPath);
                const drawingRelsXml = await readXml(drawingRelsPath);

                const imageRelationships = new Map();

                [
                    ...drawingRelsXml.getElementsByTagNameNS(
                        ns.pkg,
                        "Relationship"
                    )
                ].forEach(rel => {
                    imageRelationships.set(
                        rel.getAttribute("Id"),
                        getZipPath(
                            rel.getAttribute("Target"),
                            drawingFolder
                        )
                    );
                });

                const rowLookup = new Map(
                    bulkImportRows.map(row => [row.rowNumber, row])
                );

                const anchors = [
                    ...drawingXml.getElementsByTagNameNS(
                        ns.drawing,
                        "oneCellAnchor"
                    ),
                    ...drawingXml.getElementsByTagNameNS(
                        ns.drawing,
                        "twoCellAnchor"
                    )
                ];

                const imageExtensions = {
                    jpg: "image/jpeg",
                    jpeg: "image/jpeg",
                    png: "image/png",
                    webp: "image/webp"
                };

                for (const anchor of anchors) {
                    const from = anchor.getElementsByTagNameNS(
                        ns.drawing,
                        "from"
                    )[0];

                    if (!from) continue;

                    const rowElement = from.getElementsByTagNameNS(
                        ns.drawing,
                        "row"
                    )[0];

                    if (!rowElement) continue;

                    // Drawing XML rows are zero-based.
                    // Spreadsheet row numbers are one-based.
                    const rowNumber =
                        Number(rowElement.textContent) + 1;

                    const dress = rowLookup.get(rowNumber);

                    if (!dress) continue;

                    const blip = anchor.getElementsByTagNameNS(
                        ns.drawingMain,
                        "blip"
                    )[0];

                    if (!blip) continue;

                    const relationshipId =
                        blip.getAttributeNS(ns.rel, "embed") ||
                        blip.getAttribute("r:embed");

                    const imagePath =
                        imageRelationships.get(relationshipId);

                    if (!imagePath) continue;

                    const imageEntry = zip.file(imagePath);

                    if (!imageEntry) continue;

                    const extension = imagePath
                        .split(".")
                        .pop()
                        .toLowerCase();

                    const mimeType = imageExtensions[extension];

                    if (!mimeType) continue;

                    const imageBlob = await imageEntry.async("blob");

                    dress.imageFile = new File(
                        [imageBlob],
                        `${dress.code}.${extension}`,
                        { type: mimeType }
                    );
                }
            }
        }

        renderBulkImportPreview();

        const photoCount = bulkImportRows.filter(
            row => row.imageFile
        ).length;

        setBulkImportStatus(
            `${bulkImportRows.length} dress records found. ${photoCount} embedded photo(s) detected.`,
            "success"
        );

    } catch (error) {
        console.error("Spreadsheet read error:", error);

        bulkImportRows = [];

        if (confirmBulkImportButton) {
            confirmBulkImportButton.disabled = true;
        }

        setBulkImportStatus(
            "Unable to read spreadsheet: " + error.message,
            "error"
        );
    }
}



// ==========================================
// CONVERT SPREADSHEET ROW
// ==========================================

function convertImportRow(row, index) {
    const code = cleanCell(
        getCell(row, [
            "Dress Code",
            "Dress Name/Code",
            "Dress Name",
            "Code",
            "SKU"
        ])
    );

    const category = cleanCell(
        getCell(row, ["Category", "Dress Category", "Type"])
    );

    const size = cleanCell(
        getCell(row, ["Size", "Size & Fits", "Size and Fits"])
    );

    const bust = cleanCell(getCell(row, ["Bust"]));
    const waist = cleanCell(getCell(row, ["Waist"]));
    const length = cleanCell(getCell(row, ["Length"]));

    const price = parsePrice(
        getCell(row, ["Price (PHP)", "Price", "Rental Price", "Amount"])
    );

    const duration = cleanCell(
        getCell(row, [
            "Rental Duration (Days)",
            "Rental Duration",
            "Duration"
        ])
    ) || "3";

    const color = cleanCell(
        getCell(row, ["Color", "Dress Color"])
    );

    const notes = cleanCell(
        getCell(row, ["Notes", "Remarks", "Description"])
    );

    const measurements = [
        bust ? `Bust: ${bust}` : "",
        waist ? `Waist: ${waist}` : "",
        length ? `Length: ${length}` : ""
    ].filter(Boolean).join(" | ");

    const combinedNotes = [
        notes,
        measurements,
        `Rental duration: ${duration} days`
    ].filter(Boolean).join(" | ");

    return {
        rowNumber: index + 2,
        code,
        name: code,
        category,
        size,
        price,
        availability: "Available",
        color,
        notes: combinedNotes,
        imageUrl: "",
        imagePublicId: ""
    };
}


// ==========================================
// PREVIEW BULK IMPORT
// ==========================================

// ==========================================
// PREVIEW BULK IMPORT
// ==========================================

function renderBulkImportPreview() {
    if (!bulkImportPreview) return;

    if (!bulkImportRows.length) {
        bulkImportPreview.innerHTML = "";
        return;
    }

    const existingCodes = new Set(
        dresses.map(dress => dress.name.trim().toLowerCase())
    );

    const fileCodes = new Set();

    const rowsWithStatus = bulkImportRows.map(row => {
        const normalizedCode = String(row.code || "").trim().toLowerCase();

        const duplicate =
            existingCodes.has(normalizedCode) ||
            fileCodes.has(normalizedCode);

        if (normalizedCode) {
            fileCodes.add(normalizedCode);
        }

        return {
            ...row,
            duplicate,
            invalid: !normalizedCode
        };
    });

    const validRows = rowsWithStatus.filter(
        row => !row.duplicate && !row.invalid
    );

    const duplicateCount = rowsWithStatus.filter(
        row => row.duplicate
    ).length;

    const invalidCount = rowsWithStatus.filter(
        row => row.invalid
    ).length;

    bulkImportPreview.innerHTML = `
        <div class="bulk-import-summary">
            <div>
                <strong>${rowsWithStatus.length}</strong>
                <span>Total rows</span>
            </div>
            <div>
                <strong>${validRows.length}</strong>
                <span>Ready to import</span>
            </div>
            <div>
                <strong>${duplicateCount}</strong>
                <span>Duplicates</span>
            </div>
            <div>
                <strong>${invalidCount}</strong>
                <span>Invalid</span>
            </div>
        </div>

        <div class="bulk-table-wrap">
            <table class="bulk-table">
                <thead>
                    <tr>
                        <th>Dress Code</th>
                        <th>Category</th>
                        <th>Size</th>
                        <th>Price</th>
                        <th>Color</th>
                        <th>Photo</th>
                        <th>Status</th>
                    </tr>
                </thead>

                <tbody>
                    ${rowsWithStatus.map(row => `
                        <tr>
                            <td>
                                ${escapeHTML(row.code || "Missing code")}
                            </td>

                            <td>
                                ${escapeHTML(row.category || "-")}
                            </td>

                            <td>
                                ${escapeHTML(row.size || "-")}
                            </td>

                            <td>
                                ₱${Number(row.price || 0).toLocaleString()}
                            </td>

                            <td>
                                ${escapeHTML(row.color || "-")}
                            </td>

                            <td>
                                ${row.imageFile
            ? `<img
                                            src="${URL.createObjectURL(row.imageFile)}"
                                            alt="Dress photo"
                                            style="width:55px;height:65px;object-fit:cover;border-radius:6px;"
                                           >`
            : '<span>No photo</span>'
        }
                            </td>

                            <td>
                                ${row.invalid
            ? '<span class="import-status invalid">Missing code</span>'
            : row.duplicate
                ? '<span class="import-status duplicate">Duplicate</span>'
                : '<span class="import-status ready">Ready</span>'
        }
                            </td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;

    if (confirmBulkImportButton) {
        confirmBulkImportButton.disabled = validRows.length === 0;
        confirmBulkImportButton.textContent =
            `Import ${validRows.length} Dresses`;
    }

    setBulkImportStatus(
        `${validRows.length} dress(es) ready. ${duplicateCount} duplicate(s) and ${invalidCount} invalid row(s) will be skipped.`,
        validRows.length ? "success" : "warning"
    );
}



// ==========================================
// IMPORT ONE DRESS TO FIRESTORE
// ==========================================

// ==========================================
// IMPORT ONE DRESS TO FIRESTORE
// ==========================================

async function importOneDress(row) {
    let imageUrl = "";
    let imagePublicId = "";

    if (row.imageFile) {
        const uploaded = await uploadDressImage(row.imageFile);

        imageUrl = uploaded.url;
        imagePublicId = uploaded.publicId;
    }

    const now = new Date().toISOString();

    const fields = {
        name: firestoreValue(row.name),
        category: firestoreValue(row.category),
        size: firestoreValue(row.size),
        price: firestoreValue(row.price),
        availability: firestoreValue(row.availability),
        color: firestoreValue(row.color),
        notes: firestoreValue(row.notes),
        imageUrl: firestoreValue(imageUrl),
        imagePublicId: firestoreValue(imagePublicId),
        createdAt: firestoreValue(now),
        updatedAt: firestoreValue(now)
    };

    const response = await fetch(
        `${FIRESTORE_URL}?key=${API_KEY}`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ fields })
        }
    );

    if (!response.ok) {
        throw new Error(
            `Failed to import ${row.code}: ${response.status} ${await response.text()}`
        );
    }

    return response.json();
}


// ==========================================
// CONFIRM BULK IMPORT
// ==========================================

async function confirmBulkImport() {
    if (!bulkImportRows.length) {
        showError("Please select a spreadsheet first.");
        return;
    }

    const existingCodes = new Set(
        dresses.map(dress => dress.name.trim().toLowerCase())
    );

    const fileCodes = new Set();

    const validRows = bulkImportRows.filter(row => {
        const code = row.code.trim().toLowerCase();

        if (!code || existingCodes.has(code) || fileCodes.has(code)) {
            return false;
        }

        fileCodes.add(code);
        return true;
    });

    if (!validRows.length) {
        setBulkImportStatus("There are no valid dresses to import.", "warning");
        return;
    }

    const confirmed = confirm(
        `Import ${validRows.length} dress(es) into your inventory?\n\n` +
        "Duplicate and invalid rows will be skipped."
    );

    if (!confirmed) return;

    if (confirmBulkImportButton) {
        confirmBulkImportButton.disabled = true;
        confirmBulkImportButton.textContent = "Importing...";
    }

    setBulkImportStatus(
        `Importing ${validRows.length} dress(es)...`,
        ""
    );

    // Start a new undo history for this import.
    lastImportedDressIds = [];
    saveLastImportHistory();

    let importedCount = 0;
    const errors = [];

    for (const row of validRows) {
        try {
            const result = await importOneDress(row);
            const documentId = result.name?.split("/").pop();

            if (documentId) {
                lastImportedDressIds.push(documentId);
                saveLastImportHistory();
            }

            importedCount++;

            setBulkImportStatus(
                `Importing... ${importedCount} of ${validRows.length}`,
                ""
            );

        } catch (error) {
            console.error(`Import failed for ${row.code}:`, error);
            errors.push(`${row.code}: ${error.message}`);
        }
    }

    await loadDresses();

    if (confirmBulkImportButton) {
        confirmBulkImportButton.disabled = false;
        confirmBulkImportButton.textContent = "Import Dresses";
    }

    if (importedCount > 0) {
        const message =
            `${importedCount} dress(es) imported successfully.` +
            (errors.length
                ? ` ${errors.length} row(s) failed.`
                : "");

        setBulkImportStatus(message, errors.length ? "warning" : "success");

        alert(
            `${message}\n\n` +
            "You can use Undo Last Import to remove the records created by this import."
        );

        closeBulkImportModal();

        bulkImportRows = [];

        if (bulkImportFile) bulkImportFile.value = "";
        if (bulkImportPreview) bulkImportPreview.innerHTML = "";

    } else {
        setBulkImportStatus(
            "No dresses were imported. Check the errors and try again.",
            "error"
        );

        alert(
            "No dresses were imported.\n\n" +
            errors.join("\n")
        );
    }

    updateUndoImportButton();
}


// ==========================================
// UNDO LAST BULK IMPORT
// ==========================================

async function undoLastImport() {
    if (
        !lastImportTimestamp ||
        Date.now() - lastImportTimestamp >= 24 * 60 * 60 * 1000
    ) {
        lastImportedDressIds = [];
        lastImportTimestamp = null;
        localStorage.removeItem(LAST_IMPORT_STORAGE_KEY);
        updateUndoImportButton();

        alert("The 24-hour undo period has expired.");
        return;
    }
    if (!lastImportedDressIds.length) {
        alert("There is no recent import to undo.");
        return;
    }

    const count = lastImportedDressIds.length;

    const confirmed = confirm(
        `Are you sure you want to undo the last import?\n\n` +
        `${count} imported dress record(s) will be deleted from Firestore.\n\n` +
        "This action cannot be reversed."
    );

    if (!confirmed) return;

    const button = document.getElementById("undoLastImportButton");

    if (button) {
        button.disabled = true;
        button.textContent = "Undoing Import...";
    }

    const idsToDelete = [...lastImportedDressIds];
    const failedIds = [];

    let deleted = 0;

    for (const id of idsToDelete) {
        try {
            const response = await fetch(
                `${FIRESTORE_URL}/${encodeURIComponent(id)}?key=${API_KEY}`,
                {
                    method: "DELETE"
                }
            );

            if (!response.ok) {
                throw new Error(
                    `Firestore ${response.status}: ${await response.text()}`
                );
            }

            deleted++;

        } catch (error) {
            console.error(`Unable to undo document ${id}:`, error);
            failedIds.push(id);
        }
    }

    lastImportedDressIds = failedIds;
    saveLastImportHistory();

    await loadDresses();

    if (failedIds.length === 0) {
        alert(
            `Undo successful!\n\n` +
            `${deleted} imported dress record(s) were removed.`
        );
    } else {
        alert(
            `Undo partially completed.\n\n` +
            `Successfully deleted: ${deleted}\n` +
            `Failed to delete: ${failedIds.length}\n\n` +
            "You can click Undo Last Import again to retry the remaining records."
        );
    }
}


// ==========================================
// NAVIGATION
// ==========================================

function showSection(sectionName) {
    const selectedSection =
        document.getElementById(`${sectionName}Section`);

    if (!selectedSection || !pageSections.includes(selectedSection)) {
        console.error("Section not found:", `${sectionName}Section`);
        return;
    }

    pageSections.forEach(section => {
        section.style.display = "none";
        section.classList.remove("active-section");
    });

    selectedSection.style.display = "block";
    selectedSection.classList.add("active-section");

    navItems.forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.section === sectionName
        );
    });

    const [title, subtitle] =
        pageTitles[sectionName] || [sectionName, ""];

    const pageTitle = document.getElementById("pageTitle");
    const pageSubtitle = document.getElementById("pageSubtitle");

    if (pageTitle) pageTitle.textContent = title;
    if (pageSubtitle) pageSubtitle.textContent = subtitle;

    // Load reservations when the Reservations section is opened
    if (sectionName === "reservations") {
        loadReservations();
    }

    sidebar?.classList.remove("open");
    document.body.classList.remove("sidebar-open");
}


// ==========================================
// EVENT LISTENERS
// Reservation Event Listeners
document.getElementById("reservationSearch")
    ?.addEventListener("input", renderReservations);

document.getElementById("reservationStatusFilter")
    ?.addEventListener("change", renderReservations);

document.getElementById("refreshReservationsButton")
    ?.addEventListener("click", loadReservations);
document.getElementById("openDeletedReservationsButton")
    ?.addEventListener("click", openDeletedReservationsModal);

document.getElementById("closeDeletedReservationsButton")
    ?.addEventListener("click", closeDeletedReservationsModal);

// ADD DRESS BUTTONS
document.querySelectorAll("[data-open-add]").forEach(button => {
    button.addEventListener("click", openAddDressModal);
});


// CLOSE DRESS MODAL
document.querySelectorAll("[data-close-modal]").forEach(button => {
    button.addEventListener("click", closeDressModal);
});


// DRESS FORM
if (dressForm) {
    dressForm.addEventListener("submit", saveDress);
}
// ==========================================
// INVENTORY CARD BUTTONS
// ==========================================

inventoryGrid?.addEventListener("click", event => {

    // DETAILS BUTTON
    const detailsButton = event.target.closest(
        "[data-open-dress-details]"
    );

    if (detailsButton) {
        event.preventDefault();
        event.stopPropagation();

        openDressDetails(detailsButton.dataset.openDressDetails);
        return;
    }

    // RESERVE BUTTON
    const reserveButton = event.target.closest(
        "[data-reserve-dress]"
    );

    if (reserveButton) {
        event.preventDefault();
        event.stopPropagation();

        openReserveDressModal(reserveButton.dataset.reserveDress);
    }
});
// ==========================================
// INVENTORY CARD AND RESERVE BUTTON EVENTS
// ==========================================

if (inventoryGrid) {

    inventoryGrid.addEventListener("click", event => {

        // Preserve any existing reserve button functionality.
        const reserveButton = event.target.closest("[data-reserve-dress]");

        if (reserveButton && inventoryGrid.contains(reserveButton)) {
            event.preventDefault();
            openReserveDressModal(reserveButton.dataset.reserveDress);
            return;
        }

        // Open dress details when the card is clicked.
        const card = event.target.closest("[data-dress-details]");

        if (!card || !inventoryGrid.contains(card)) return;

        if (event.target.closest("button, a, input, select, textarea")) {
            return;
        }

        openDressDetails(card.dataset.dressDetails);
    });


    // Keyboard accessibility for inventory cards.
    inventoryGrid.addEventListener("keydown", event => {

        const card = event.target.closest("[data-dress-details]");

        if (!card || !inventoryGrid.contains(card)) return;

        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openDressDetails(card.dataset.dressDetails);
        }
    });
}
// SIDEBAR NAVIGATION
navItems.forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.section);
    });
});


// DASHBOARD NAVIGATION
document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.go);
    });
});


// MOBILE MENU
if (mobileMenu) {
    mobileMenu.addEventListener("click", () => {
        sidebar?.classList.toggle("open");
    });
}


// SEARCH AND FILTERS
if (searchInput) {
    searchInput.addEventListener("input", renderInventory);
}

if (categoryFilter) {
    categoryFilter.addEventListener("change", renderInventory);
}

if (availabilityFilter) {
    availabilityFilter.addEventListener("change", renderInventory);
}


// BULK IMPORT OPEN
if (openBulkImportButton) {
    openBulkImportButton.addEventListener(
        "click",
        openBulkImportModal
    );
}


// BULK IMPORT CLOSE
document.querySelectorAll("[data-close-import]").forEach(button => {
    button.addEventListener("click", closeBulkImportModal);
});


// BULK FILE INPUT
if (bulkImportFile) {
    bulkImportFile.addEventListener("change", event => {
        const file = event.target.files?.[0];

        if (file) {
            readBulkImportFile(file);
        }
    });
}


// BULK IMPORT CONFIRM
if (confirmBulkImportButton) {
    confirmBulkImportButton.addEventListener(
        "click",
        confirmBulkImport
    );
}


// UNDO LAST IMPORT
const undoLastImportButton = document.getElementById("undoLastImportButton");

if (undoLastImportButton) {
    undoLastImportButton.addEventListener("click", undoLastImport);
}


// ESCAPE KEY
document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        if (dressModal?.classList.contains("active")) {
            closeDressModal();
        }

        if (bulkImportModal?.classList.contains("active")) {
            closeBulkImportModal();
        }
    }
    if (dressDetailsModal?.classList.contains("active")) {
        closeDressDetails();
    }
});


// ==========================================
// HELPERS
// ==========================================

function getAvailabilityClass(status) {
    if (status === "Available") return "available";
    if (status === "Reserved") return "reserved";
    if (status === "Rented") return "rented";
    if (status === "Maintenance") return "maintenance";

    return "";
}


function escapeHTML(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


function showError(message) {
    console.error(message);
    alert(message);
}

// ==========================================
// RESERVATIONS
// ==========================================

let reservations = [];
let activeReservationId = null;

// ==========================================
// ADMIN RESERVE DRESS
// ==========================================

const reserveDressModal = document.getElementById("reserveDressModal");
const reserveDressForm = document.getElementById("reserveDressForm");
const reserveDressSelect = document.getElementById("reserveDressSelect");
const reservePickupDate = document.getElementById("reservePickupDate");
const reserveReturnDate = document.getElementById("reserveReturnDate");
const reservePickupDateDisplay =
    document.getElementById("reservePickupDateDisplay");

const reserveReturnDateDisplay =
    document.getElementById("reserveReturnDateDisplay");

const reservePickupCalendar =
    document.getElementById("reservePickupCalendar");

const reserveReturnCalendar =
    document.getElementById("reserveReturnCalendar");

let pickupCalendarMonth = new Date();
let returnCalendarMonth = new Date();
let activeDatePicker = null;
const reserveRentalPrice = document.getElementById("reserveRentalPrice");
const reserveDressMessage = document.getElementById("reserveDressMessage");
const saveReservationButton = document.getElementById("saveReservationButton");

function renderReservationCalendar(type) {
    const isPickup = type === "pickup";

    const calendar = isPickup
        ? reservePickupCalendar
        : reserveReturnCalendar;

    const selectedMonth = isPickup
        ? pickupCalendarMonth
        : returnCalendarMonth;

    if (!calendar) return;

    const dressId = reserveDressSelect.value;
    const reservedDates = getReservedDatesForDress(dressId);

    // Get today's date using local time
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    const year = selectedMonth.getFullYear();
    const month = selectedMonth.getMonth();

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const selectedPickup = reservePickupDate.value;
    const selectedReturn = reserveReturnDate.value;

    const monthName = selectedMonth.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric"
    });

    let html = `
        <div class="calendar-header">
            <button type="button" data-calendar-action="prev"
                data-calendar-type="${type}">‹</button>
            <strong>${monthName}</strong>
            <button type="button" data-calendar-action="next"
                data-calendar-type="${type}">›</button>
        </div>
        <div class="calendar-weekdays">
            <span>Sun</span><span>Mon</span><span>Tue</span>
            <span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
        </div>
        <div class="calendar-days">
    `;

    for (let i = 0; i < firstDay; i++) {
        html += `<span class="calendar-empty"></span>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateString = [
            year,
            String(month + 1).padStart(2, "0"),
            String(day).padStart(2, "0")
        ].join("-");

        const isPastDate = dateString < todayString;
        const isReserved = reservedDates.has(dateString);

        const isBeforePickup =
            !isPickup && selectedPickup && dateString < selectedPickup;

        const isAfterReturn =
            isPickup && selectedReturn && dateString > selectedReturn;

        const isBlocked =
            isPastDate ||
            isReserved ||
            isBeforePickup ||
            isAfterReturn;

        const isSelected = dateString === (
            isPickup ? selectedPickup : selectedReturn
        );

        html += `
            <button type="button"
                class="calendar-day ${isSelected ? "selected" : ""} ${isReserved ? "reserved" : ""}"
                data-calendar-date="${dateString}"
                data-calendar-type="${type}"
                ${isBlocked ? "disabled" : ""}>
                ${day}
            </button>
        `;
    }

    html += `</div>`;

    calendar.innerHTML = html;
}

// Open pickup calendar
reservePickupDateDisplay?.addEventListener("click", () => {
    if (!reserveDressSelect.value) {
        alert("Please select a dress first.");
        return;
    }

    activeDatePicker = "pickup";
    reservePickupCalendar.hidden = false;
    reserveReturnCalendar.hidden = true;

    pickupCalendarMonth = reservePickupDate.value
        ? new Date(`${reservePickupDate.value}T00:00:00`)
        : new Date(`${getMinimumPickupDate()}T00:00:00`);

    renderReservationCalendar("pickup");
});


// Open return calendar
reserveReturnDateDisplay?.addEventListener("click", () => {
    if (!reserveDressSelect.value) {
        alert("Please select a dress first.");
        return;
    }

    if (!reservePickupDate.value) {
        alert("Please select a pickup date first.");
        return;
    }

    activeDatePicker = "return";
    reservePickupCalendar.hidden = true;
    reserveReturnCalendar.hidden = false;

    returnCalendarMonth = reserveReturnDate.value
        ? new Date(`${reserveReturnDate.value}T00:00:00`)
        : new Date(`${reservePickupDate.value}T00:00:00`);

    renderReservationCalendar("return");
});


// Handle calendar navigation and date selection
document.addEventListener("click", event => {
    const navigationButton = event.target.closest(
        "[data-calendar-action]"
    );

    if (navigationButton) {
        const type = navigationButton.dataset.calendarType;
        const action = navigationButton.dataset.calendarAction;

        const month = type === "pickup"
            ? pickupCalendarMonth
            : returnCalendarMonth;

        month.setMonth(
            month.getMonth() + (action === "next" ? 1 : -1)
        );

        if (type === "pickup") {
            pickupCalendarMonth = month;
        } else {
            returnCalendarMonth = month;
        }

        renderReservationCalendar(type);
        return;
    }

    const dateButton = event.target.closest("[data-calendar-date]");

    if (dateButton && !dateButton.disabled) {
        const date = dateButton.dataset.calendarDate;
        const type = dateButton.dataset.calendarType;

        const formattedDate = new Date(
            `${date}T00:00:00`
        ).toLocaleDateString("en-PH", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });

        if (type === "pickup") {
            reservePickupDate.value = date;
            reservePickupDateDisplay.value = formattedDate;

            // Clear return date if it is no longer valid.
            if (reserveReturnDate.value && reserveReturnDate.value <= date) {
                reserveReturnDate.value = "";
                reserveReturnDateDisplay.value = "";
            }

            // Automatically proceed to Return Date.
            reservePickupCalendar.hidden = true;
            reserveReturnCalendar.hidden = false;
            activeDatePicker = "return";

            returnCalendarMonth = reserveReturnDate.value
                ? new Date(`${reserveReturnDate.value}T00:00:00`)
                : new Date(`${date}T00:00:00`);

            renderReservationCalendar("return");

        } else {
            reserveReturnDate.value = date;
            reserveReturnDateDisplay.value = formattedDate;

            reserveReturnCalendar.hidden = true;
            activeDatePicker = null;

            // Move down to Customer Details.
            document.getElementById("reservationCustomerSection")
                ?.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
        }

        return;
    }

    // Close calendars when clicking outside
    if (
        !event.target.closest(".custom-date-picker") &&
        !event.target.closest(".reserve-dress-selector")
    ) {
        reservePickupCalendar.hidden = true;
        reserveReturnCalendar.hidden = true;
        activeDatePicker = null;
    }
});
function getMinimumPickupDate() {
    const date = new Date();

    // Use local calendar date to avoid UTC date shifting.
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + 2);

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


function getReservedDatesForDress(dressId) {
    const reservedDates = new Set();

    if (!dressId || !Array.isArray(reservations)) {
        return reservedDates;
    }

    reservations.forEach(reservation => {
        const status = String(reservation.status || "").toLowerCase();

        if (
            String(reservation.dressId) !== String(dressId) ||
            !["pending", "confirmed"].includes(status)
        ) {
            return;
        }

        const pickup = new Date(`${reservation.pickupDate}T00:00:00`);
        const returnDate = new Date(`${reservation.returnDate}T00:00:00`);

        if (
            isNaN(pickup.getTime()) ||
            isNaN(returnDate.getTime()) ||
            returnDate < pickup
        ) {
            return;
        }

        // Block 2 days before pickup.
        const blockedStart = new Date(pickup);
        blockedStart.setDate(blockedStart.getDate() - 2);

        // Block 1 day after return.
        const blockedEnd = new Date(returnDate);
        blockedEnd.setDate(blockedEnd.getDate() + 1);

        // Add every blocked date, including pickup and return.
        const current = new Date(blockedStart);

        while (current <= blockedEnd) {
            const year = current.getFullYear();
            const month = String(current.getMonth() + 1).padStart(2, "0");
            const day = String(current.getDate()).padStart(2, "0");

            reservedDates.add(`${year}-${month}-${day}`);

            current.setDate(current.getDate() + 1);
        }
    });

    return reservedDates;
}


function updateSelectedReservationDress(dress) {
    const card = document.getElementById("selectedReservationDress");
    const image = document.getElementById("selectedReservationDressImage");
    const name = document.getElementById("selectedReservationDressName");
    const details = document.getElementById("selectedReservationDressDetails");
    const price = document.getElementById("selectedReservationDressPrice");

    if (!card || !dress) return;

    const photo =
        dress.photos?.[0]?.url ||
        dress.imageUrl ||
        "";

    if (image) {
        image.src = photo;
        image.alt = dress.name || "Selected dress";
        image.hidden = !photo;
    }

    if (name) name.textContent = dress.name || "Selected Dress";

    if (details) {
        details.textContent = [
            dress.category,
            dress.size,
            dress.color
        ].filter(Boolean).join(" • ");
    }

    if (price) {
        price.textContent =
            `₱${Number(dress.price || 0).toLocaleString()}`;
    }

    card.hidden = false;
}
function openReserveDressModal(selectedDressId = "") {
    if (!reserveDressModal || !reserveDressForm) return;

    reserveDressForm.reset();

    reserveDressMessage.textContent = "";
    reserveDressMessage.className = "";

    reserveDressForm.elements.reserveStatus.value = "Confirmed";

    // Populate the hidden dress select for existing reservation logic.
    populateReserveDressOptions();

    // Clear previous date selections.
    reservePickupDate.value = "";
    reserveReturnDate.value = "";
    reservePickupDateDisplay.value = "";
    reserveReturnDateDisplay.value = "";

    reservePickupCalendar.hidden = true;
    reserveReturnCalendar.hidden = true;
    activeDatePicker = null;

    // Preselect and display the dress.
    if (selectedDressId) {
        const selectedDress = dresses.find(
            dress => String(dress.id) === String(selectedDressId)
        );

        if (selectedDress) {
            reserveDressSelect.value = selectedDress.id;

            updateReserveDressPrice();
            updateSelectedReservationDress(selectedDress);
        }
    }

    // Set minimum dates.
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const localToday = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    reservePickupDate.min = localToday;
    reserveReturnDate.min = localToday;

    reserveDressModal.classList.add("active");
    reserveDressModal.setAttribute("aria-hidden", "false");
}

function openReserveDressModal(selectedDressId = "") {
    if (!reserveDressModal || !reserveDressForm) return;

    // Reset the reservation form
    reserveDressForm.reset();

    // Populate the hidden dress select first
    populateReserveDressOptions();

    // Clear previously selected dates
    if (reservePickupDate) reservePickupDate.value = "";
    if (reserveReturnDate) reserveReturnDate.value = "";

    if (reservePickupDateDisplay) {
        reservePickupDateDisplay.value = "";
        reservePickupDateDisplay.textContent = "Select pickup date";
    }

    if (reserveReturnDateDisplay) {
        reserveReturnDateDisplay.value = "";
        reserveReturnDateDisplay.textContent = "Select return date";
    }

    // Find the selected dress from inventory
    const selectedDress = dresses.find(
        dress => String(dress.id) === String(selectedDressId)
    );

    if (selectedDress) {
        // Set the hidden select value
        reserveDressSelect.value = String(selectedDress.id);

        // Update the selected dress information and rental price
        updateReserveDressPrice();
        updateSelectedReservationDress(selectedDress);
    } else {
        reserveDressSelect.value = "";

        updateReserveDressPrice();

        if (typeof updateSelectedReservationDress === "function") {
            updateSelectedReservationDress(null);
        }
    }

    // Reset reservation message
    if (reserveDressMessage) {
        reserveDressMessage.textContent = "";
        reserveDressMessage.className = "";
    }

    // Show the modal
    reserveDressModal.classList.add("active");
    reserveDressModal.setAttribute("aria-hidden", "false");

    document.body.classList.add("modal-open");
}


function closeReserveDressModal() {
    if (!reserveDressModal) return;

    reserveDressModal.classList.remove("active");
    reserveDressModal.setAttribute("aria-hidden", "true");
}


const reserveDressDropdownButton =
    document.getElementById("reserveDressDropdownButton");

const reserveDressDropdown =
    document.getElementById("reserveDressDropdown");

const reserveDressOptions =
    document.getElementById("reserveDressOptions");

const reserveDressSelectedText =
    document.getElementById("reserveDressSelectedText");


function toggleReserveDressDropdown(forceClose = false) {
    if (!reserveDressDropdown || !reserveDressDropdownButton) return;

    const shouldOpen =
        !forceClose && reserveDressDropdown.hidden;

    reserveDressDropdown.hidden = !shouldOpen;

    reserveDressDropdownButton.setAttribute(
        "aria-expanded",
        String(shouldOpen)
    );

    reserveDressDropdownButton.classList.toggle(
        "active",
        shouldOpen
    );
}

function populateReserveDressOptions() {
    if (!reserveDressSelect) {
        console.error("reserveDressSelect element not found.");
        return;
    }

    // Clear and reset the hidden dress select
    reserveDressSelect.innerHTML = `
        <option value="">Choose a dress</option>
    `;

    // Populate it using the dresses loaded from Firestore
    const sortedDresses = [...dresses].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""))
    );

    sortedDresses.forEach(dress => {
        const option = document.createElement("option");

        option.value = String(dress.id);
        option.textContent = dress.name || "Unnamed Dress";

        reserveDressSelect.appendChild(option);
    });
}



// Dropdown button
reserveDressDropdownButton?.addEventListener("click", () => {
    toggleReserveDressDropdown();
});


// Close when clicking outside
document.addEventListener("click", event => {
    const selector = document.querySelector(".reserve-dress-selector");

    if (selector && !selector.contains(event.target)) {
        toggleReserveDressDropdown(true);
    }
});

function updateReserveDressPrice() {
    const selectedDress = dresses.find(
        dress => dress.id === reserveDressSelect?.value
    );

    if (!selectedDress) {
        reserveRentalPrice.value = "";
        return;
    }

    reserveRentalPrice.value = Number(selectedDress.price || 0);
}

function showReserveDressMessage(message, type = "error") {
    if (!reserveDressMessage) return;

    reserveDressMessage.textContent = message;
    reserveDressMessage.className = `reserve-dress-message ${type}`;
}

function hasReservationConflict(dressId, pickupDate, returnDate) {
    return reservations.some(reservation => {
        const sameDress = reservation.dressId === dressId;

        const activeStatus = [
            "Pending",
            "Confirmed"
        ].includes(reservation.status);

        if (!sameDress || !activeStatus) return false;

        return (
            pickupDate <= reservation.returnDate &&
            returnDate >= reservation.pickupDate
        );
    });
}

function makeAdminReservationReference() {
    const date = new Date()
        .toISOString()
        .slice(2, 10)
        .replace(/-/g, "");

    const random = Math.random()
        .toString(36)
        .substring(2, 7)
        .toUpperCase();

    return `MR-${date}-${random}`;
}


async function saveAdminReservation(event) {
    event.preventDefault();

    const selectedDress = dresses.find(
        dress => dress.id === reserveDressSelect.value
    );

    if (!selectedDress) {
        showReserveDressMessage("Please select a dress.");
        return;
    }

    const customerName = document
        .getElementById("reserveCustomerName").value.trim();

    const contact = document
        .getElementById("reserveCustomerContact").value.trim();

    const customerEmail = document
        .getElementById("reserveCustomerEmail").value.trim();

    const pickupDate = reservePickupDate.value;
    const returnDate = reserveReturnDate.value;

    const rentalPrice = Number(reserveRentalPrice.value || 0);

    const deposit = Number(
        document.getElementById("reserveDeposit").value || 0
    );

    const paymentStatus =
        document.getElementById("reservePaymentStatus").value;

    const status =
        document.getElementById("reserveStatus").value;

    const notes =
        document.getElementById("reserveNotes").value.trim();

    // Validate required fields.
    if (!customerName || !contact || !pickupDate || !returnDate) {
        showReserveDressMessage(
            "Please complete all required fields."
        );
        return;
    }

    // Prevent reservations with past pickup dates.
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const selectedPickupDate = new Date(`${pickupDate}T00:00:00`);

    if (selectedPickupDate < today) {
        showReserveDressMessage(
            "Pickup date cannot be in the past."
        );
        return;
    }

    // Validate return date.
    if (returnDate < pickupDate) {
        showReserveDressMessage(
            "Return date cannot be earlier than pickup date."
        );
        return;
    }

    // Get unavailable dates from existing Pending and Confirmed reservations.
    const reservedDates = getReservedDatesForDress(selectedDress.id);

    // Apply the buffer period to the new reservation:
    // 2 days before pickup.
    const requestedBlockedStart = new Date(`${pickupDate}T00:00:00`);
    requestedBlockedStart.setDate(
        requestedBlockedStart.getDate() - 2
    );

    // 1 day after return.
    const requestedBlockedEnd = new Date(`${returnDate}T00:00:00`);
    requestedBlockedEnd.setDate(
        requestedBlockedEnd.getDate() + 1
    );

    // Check whether the new reservation conflicts with existing reservations.
    let hasConflict = false;
    const currentDate = new Date(requestedBlockedStart);

    while (currentDate <= requestedBlockedEnd) {
        const year = currentDate.getFullYear();
        const month = String(currentDate.getMonth() + 1).padStart(2, "0");
        const day = String(currentDate.getDate()).padStart(2, "0");

        const dateString = `${year}-${month}-${day}`;

        if (reservedDates.has(dateString)) {
            hasConflict = true;
            break;
        }

        currentDate.setDate(currentDate.getDate() + 1);
    }

    if (hasConflict) {
        showReserveDressMessage(
            "This dress is unavailable because the selected dates overlap an existing reservation or its buffer period."
        );
        return;
    }

    // Generate reservation reference.
    const reservationId = makeAdminReservationReference();

    const reservationData = {
        reservationId,
        customerName,
        contact,
        customerEmail,
        dressId: selectedDress.id,
        dressName: selectedDress.name,
        dressSize: selectedDress.size || "",
        dressColor: selectedDress.color || "",
        reservationDate: new Date().toISOString(),
        pickupDate,
        returnDate,
        rentalPrice,
        deposit,
        paymentStatus,
        status,
        notes
    };

    const fields = {};

    Object.entries(reservationData).forEach(([key, value]) => {
        fields[key] = firestoreValue(value);
    });

    try {
        saveReservationButton.disabled = true;
        saveReservationButton.textContent = "Saving...";

        const response = await fetch(
            `${RESERVATIONS_URL}?key=${API_KEY}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ fields })
            }
        );

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        closeReserveDressModal();

        await loadReservations();

        alert(
            `Reservation successfully created!\n\n` +
            `Reference: ${reservationId}\n` +
            `Customer: ${customerName}\n` +
            `Dress: ${selectedDress.name}\n` +
            `Status: ${status}`
        );

    } catch (error) {
        console.error("Admin reservation error:", error);

        showReserveDressMessage(
            error.message || "Unable to save reservation."
        );

    } finally {
        saveReservationButton.disabled = false;
        saveReservationButton.textContent = "Confirm Reservation";
    }
}

// ADMIN RESERVE DRESS EVENTS

document.getElementById("openReserveDressButton")
    ?.addEventListener("click", openReserveDressModal);

document.querySelectorAll("[data-close-reserve-dress]")
    .forEach(button => {
        button.addEventListener("click", closeReserveDressModal);
    });

reserveDressSelect?.addEventListener(
    "change",
    updateReserveDressPrice
);

reservePickupDate?.addEventListener("change", () => {
    reserveReturnDate.min = reservePickupDate.value;

    if (
        reserveReturnDate.value &&
        reserveReturnDate.value < reservePickupDate.value
    ) {
        reserveReturnDate.value = "";
    }
});

reserveDressForm?.addEventListener(
    "submit",
    saveAdminReservation
);

function getRentalDays(pickupDate, returnDate) {
    if (!pickupDate || !returnDate) return 0;

    const pickup = new Date(`${pickupDate}T00:00:00Z`);
    const returned = new Date(`${returnDate}T00:00:00Z`);

    if (isNaN(pickup.getTime()) || isNaN(returned.getTime())) {
        return 0;
    }

    return Math.round(
        (returned - pickup) / (24 * 60 * 60 * 1000)
    );
}

async function processCompletedReservations() {
    const today = new Date();
    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    for (const reservation of reservations) {
        const status = String(reservation.status || "").toLowerCase();

        if (!["confirmed", "completed"].includes(status)) continue;

        const fields = {};
        let discountAppliedNow = false;

        // Automatically deduct ₱50 for exactly one-day rentals.
        const rentalDays = getRentalDays(
            reservation.pickupDate,
            reservation.returnDate
        );

        if (rentalDays === 1 && !reservation.oneDayDiscountApplied) {
            const originalPrice = Number(reservation.rentalPrice || 0);

            fields.rentalPrice = {
                doubleValue: Math.max(0, originalPrice - 50)
            };

            fields.oneDayDiscountApplied = {
                booleanValue: true
            };

            reservation.rentalPrice = Math.max(0, originalPrice - 50);
            reservation.oneDayDiscountApplied = true;
            discountAppliedNow = true;
        }

        if (Object.keys(fields).length) {
            fields.updatedAt = {
                stringValue: new Date().toISOString()
            };

            const updateMask = Object.keys(fields)
                .map(field =>
                    `updateMask.fieldPaths=${encodeURIComponent(field)}`
                )
                .join("&");

            const response = await fetch(
                `${RESERVATIONS_URL}/${encodeURIComponent(reservation.id)}?key=${API_KEY}&${updateMask}`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ fields })
                }
            );

            if (!response.ok) {
                throw new Error(
                    `Unable to update reservation ${reservation.id}: ${await response.text()}`
                );
            }
        }

        if (discountAppliedNow) {
            alert(
                `₱50 automatically deducted!\n\n` +
                `Customer: ${reservation.customerName}\n` +
                `Dress: ${reservation.dressName}\n` +
                `One-day rental discount applied.\n` +
                `New rental price: ₱${Number(reservation.rentalPrice).toLocaleString("en-PH")}`
            );
        }
    }
}

// ==========================================
// LATE RETURN NOTIFICATIONS
// ==========================================

function renderLateReturnNotifications() {
    const panel = document.getElementById("lateReturnNotifications");
    const countElement = document.getElementById("lateReturnCount");
    const list = document.getElementById("lateReturnList");

    if (!panel || !countElement || !list) return;

    // Get today's date in the browser's local timezone.
    const today = new Date();

    const todayString = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    // Find confirmed reservations whose return date has passed.
    const lateReservations = reservations.filter(reservation => {
        const status = String(reservation.status || "")
            .trim()
            .toLowerCase();

        const returnDate = String(reservation.returnDate || "").trim();

        return (
            status === "confirmed" &&
            /^\d{4}-\d{2}-\d{2}$/.test(returnDate) &&
            returnDate < todayString
        );
    });

    // Hide the notification panel if there are no late returns.
    if (!lateReservations.length) {
        panel.hidden = true;
        list.innerHTML = "";
        countElement.textContent = "0 overdue";
        return;
    }

    panel.hidden = false;

    countElement.textContent =
        `${lateReservations.length} overdue`;

    // Calculate overdue days using calendar dates.
    const getOverdueDays = returnDate => {
        const todayUTC = new Date(`${todayString}T00:00:00Z`);
        const returnUTC = new Date(`${returnDate}T00:00:00Z`);

        return Math.floor(
            (todayUTC - returnUTC) / (24 * 60 * 60 * 1000)
        );
    };

    const formatDate = dateString => {
        const [year, month, day] = dateString.split("-");

        return new Date(
            Number(year),
            Number(month) - 1,
            Number(day)
        ).toLocaleDateString("en-PH", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    };

    list.innerHTML = lateReservations.map(reservation => {
        const overdueDays = getOverdueDays(reservation.returnDate);

        return `
            <div class="late-return-item">

                <div class="late-return-info">
                    <strong>
                        ${escapeHTML(reservation.dressName || "Unknown Dress")}
                    </strong>

                    <span>
                        Customer:
                        ${escapeHTML(reservation.customerName || "—")}
                    </span>

                    <span>
                        Return date:
                        ${escapeHTML(formatDate(reservation.returnDate))}
                    </span>

                    <span class="late-return-overdue">
                        ${overdueDays} day${overdueDays === 1 ? "" : "s"} overdue
                    </span>
                </div>

                <button
                    type="button"
                    class="late-return-view-btn"
                    data-late-reservation-id="${escapeHTML(reservation.id)}">
                    View Reservation
                </button>

            </div>
        `;
    }).join("");

    // Open the existing reservation details modal.
    list.querySelectorAll("[data-late-reservation-id]")
        .forEach(button => {
            button.addEventListener("click", () => {
                const id = button.dataset.lateReservationId;

                if (id) {
                    viewReservation(id);
                }
            });
        });
}

async function loadReservations() {
    const tableBody = document.getElementById("reservationsTableBody");

    try {
        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7">Loading reservations...</td>
                </tr>
            `;
        }

        const response = await fetch(
            `${RESERVATIONS_URL}?key=${API_KEY}`
        );

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        const data = await response.json();

        reservations = (data.documents || []).map(doc => {
            const fields = doc.fields || {};

            const getValue = field => {
                const value = fields[field];

                if (!value) return "";

                return value.stringValue ??
                    value.integerValue ??
                    value.doubleValue ??
                    value.booleanValue ??
                    value.timestampValue ??
                    "";
            };

            return {
                id: doc.name.split("/").pop(),
                reservationId: getValue("reservationId"),
                customerName: getValue("customerName"),
                contact: getValue("contact"),
                customerEmail: getValue("customerEmail"),
                dressId: getValue("dressId"),
                dressName: getValue("dressName"),
                dressCode: getValue("dressCode"),
                dressSize: getValue("dressSize"),
                dressColor: getValue("dressColor"),
                reservationDate: getValue("reservationDate"),
                pickupDate: getValue("pickupDate"),
                returnDate: getValue("returnDate"),
                rentalPrice: getValue("rentalPrice"),
                deposit: getValue("deposit"),
                paymentStatus: getValue("paymentStatus"),
                status: getValue("status"),
                notes: getValue("notes"),
                oneDayDiscountApplied:
                    getValue("oneDayDiscountApplied") === true
            };
        });

        // Automatically process completed reservations and discounts.
        await processCompletedReservations();

        console.log(
            "Reservations successfully loaded:",
            reservations.length
        );

    } catch (error) {
        console.error("Reservation loading error:", error);

        reservations = [];

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7">
                        Unable to load reservations.
                    </td>
                </tr>
            `;
        }

        return;

    } finally {
        // Refresh reservation records and notifications.
        renderReservations();
        renderLateReturnNotifications();
        renderInventory();
        updateDashboardStats();
    }
}


// ==========================================
// DELETED RESERVATION HISTORY
// ==========================================

const DELETED_RESERVATIONS_URL =
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/deletedReservations`;


async function loadDeletedReservations() {
    const list = document.getElementById("deletedReservationsList");
    if (!list) return;

    list.innerHTML = `<p class="empty-state">Loading deleted reservations...</p>`;

    try {
        const response = await fetch(
            `${DELETED_RESERVATIONS_URL}?key=${API_KEY}`
        );

        if (!response.ok) {
            throw new Error(
                `Firestore ${response.status}: ${await response.text()}`
            );
        }

        const data = await response.json();
        const documents = data.documents || [];

        if (!documents.length) {
            list.innerHTML = `
                <p class="empty-state">
                    No deleted reservations yet.
                </p>
            `;
            return;
        }

        // Read Firestore field values
        const getValue = (fields, field) => {
            const value = fields?.[field];
            if (!value) return "";

            return value.stringValue ??
                value.integerValue ??
                value.doubleValue ??
                value.booleanValue ??
                value.timestampValue ??
                "";
        };

        // Format dates for display
        const formatDate = value => {
            if (!value) return "—";

            const date = new Date(value);

            if (Number.isNaN(date.getTime())) {
                return String(value);
            }

            return date.toLocaleDateString("en-PH", {
                month: "short",
                day: "numeric",
                year: "numeric"
            });
        };

        // Build deleted reservation cards
        list.innerHTML = documents.map(doc => {
            const fields = doc.fields || {};
            const archiveId = doc.name.split("/").pop();

            // Original reservation data
            const originalFields =
                fields.originalFields?.mapValue?.fields || {};

            const customer =
                getValue(fields, "customerName") ||
                getValue(originalFields, "customerName") ||
                "Unknown Customer";

            const dressName =
                getValue(fields, "dressName") ||
                getValue(originalFields, "dressName") ||
                "Unknown Dress";

            const reference =
                getValue(originalFields, "reservationId") ||
                getValue(fields, "originalDocumentId") ||
                archiveId;

            const reservationDate =
                getValue(originalFields, "reservationDate");

            const rentalPrice = Number(
                getValue(originalFields, "rentalPrice") || 0
            );

            const deletedAt = getValue(fields, "deletedAt");

            const archiveStatus =
                getValue(fields, "archiveStatus") || "Deleted";

            // Match the archived reservation to the dress inventory
            const dressId = getValue(originalFields, "dressId");

            const dress = dresses.find(item =>
                String(item.id) === String(dressId)
            );

            const dressImage =
                dress?.photos?.[0]?.url ||
                dress?.imageUrl ||
                "";

            return `
                <article class="deleted-reservation-card">

                    <div class="deleted-reservation-photo">
                        ${dressImage
                    ? `
                                <img
                                    src="${escapeHTML(dressImage)}"
                                    alt="${escapeHTML(dressName)}"
                                    loading="lazy"
                                >
                            `
                    : `
                                <div class="deleted-photo-placeholder">
                                    <span>MALEA</span>
                                    <small>No Photo</small>
                                </div>
                            `
                }
                    </div>

                    <div class="deleted-reservation-info">

                        <div class="deleted-reservation-top">
                            <span class="deleted-reference">
                                REF. ${escapeHTML(reference)}
                            </span>

                            <span class="deleted-status">
                                ${escapeHTML(archiveStatus)}
                            </span>
                        </div>

                        <h3>${escapeHTML(customer)}</h3>

                        <p class="deleted-dress-name">
                            ${escapeHTML(dressName)}
                        </p>

                        <div class="deleted-reservation-meta">

                            <div>
                                <span>RESERVATION DATE</span>
                                <strong>
                                    ${escapeHTML(formatDate(reservationDate))}
                                </strong>
                            </div>

                            <div>
                                <span>RENTAL PRICE</span>
                                <strong>
                                    ₱${rentalPrice.toLocaleString("en-PH", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                })}
                                </strong>
                            </div>

                        </div>

                        <div class="deleted-reservation-footer">

                            <small>
                                Deleted ${escapeHTML(formatDate(deletedAt))}
                            </small>

                            ${archiveStatus === "Deleted"
                    ? `
                                    <button
                                        type="button"
                                        class="primary-btn deleted-restore-btn"
                                        onclick="restoreDeletedReservation('${escapeHTML(archiveId)}')">
                                        Restore Reservation
                                    </button>
                                `
                    : `
                                    <span class="restored-label">
                                        Previously Restored
                                    </span>
                                `
                }

                        </div>

                    </div>

                </article>
            `;
        }).join("");

    } catch (error) {
        console.error("Deleted reservations loading error:", error);

        list.innerHTML = `
            <p class="empty-state">
                Unable to load deleted reservations.
            </p>
        `;
    }
}


async function restoreDeletedReservation(archiveId) {
    if (!confirm("Restore this reservation? The system will check for date conflicts first.")) {
        return;
    }

    try {
        const archiveURL =
            `${DELETED_RESERVATIONS_URL}/${encodeURIComponent(archiveId)}?key=${API_KEY}`;

        // Retrieve archived reservation
        const archiveResponse = await fetch(archiveURL);

        if (!archiveResponse.ok) {
            throw new Error("Unable to retrieve archived reservation.");
        }

        const archiveDocument = await archiveResponse.json();
        const archiveFields = archiveDocument.fields || {};

        const getValue = (fields, field) => {
            const value = fields?.[field];
            if (!value) return "";

            return value.stringValue ??
                value.integerValue ??
                value.doubleValue ??
                value.timestampValue ??
                "";
        };

        if (getValue(archiveFields, "archiveStatus") !== "Deleted") {
            alert("This reservation is not available for restoration.");
            return;
        }

        const originalId = getValue(archiveFields, "originalDocumentId");
        const originalFields =
            archiveFields.originalFields?.mapValue?.fields;

        if (!originalId || !originalFields) {
            throw new Error("The archived reservation data is incomplete.");
        }

        const currentUser = firebase.auth().currentUser;
        const restoredBy = currentUser?.email || currentUser?.uid || "Admin";

        // Check whether the original document already exists
        const originalURL =
            `${RESERVATIONS_URL}/${encodeURIComponent(originalId)}?key=${API_KEY}`;

        const existingResponse = await fetch(originalURL);

        if (existingResponse.ok) {
            alert("This reservation already exists in the active Reservations list.");
            return;
        }

        if (existingResponse.status !== 404) {
            throw new Error("Unable to check the original reservation document.");
        }

        // Read the archived reservation details
        const dressId = getValue(originalFields, "dressId");
        const pickupDate = getValue(originalFields, "pickupDate");
        const returnDate = getValue(originalFields, "returnDate");
        const reservationStatus = getValue(originalFields, "status");

        // Check conflicts for Pending and Confirmed reservations
        if (
            ["Pending", "Confirmed"].includes(reservationStatus) &&
            dressId && pickupDate && returnDate
        ) {
            const activeResponse = await fetch(
                `${RESERVATIONS_URL}?key=${API_KEY}`
            );

            if (!activeResponse.ok) {
                throw new Error("Unable to check existing reservations.");
            }

            const activeData = await activeResponse.json();
            const activeDocuments = activeData.documents || [];

            const toDate = value => {
                const date = new Date(`${value}T00:00:00Z`);
                return Number.isNaN(date.getTime()) ? null : date;
            };

            const addDays = (date, days) => {
                const result = new Date(date);
                result.setUTCDate(result.getUTCDate() + days);
                return result;
            };

            const requestedStart = addDays(toDate(pickupDate), -2);
            const requestedEnd = addDays(toDate(returnDate), 2);

            if (!requestedStart || !requestedEnd) {
                throw new Error("The archived reservation has invalid rental dates.");
            }

            const conflict = activeDocuments.some(doc => {
                const fields = doc.fields || {};

                const existingDressId = getValue(fields, "dressId");
                const existingStatus = getValue(fields, "status");
                const existingPickup = toDate(getValue(fields, "pickupDate"));
                const existingReturn = toDate(getValue(fields, "returnDate"));

                if (
                    existingDressId !== dressId ||
                    !["Pending", "Confirmed"].includes(existingStatus) ||
                    !existingPickup ||
                    !existingReturn
                ) {
                    return false;
                }

                const existingStart = addDays(existingPickup, -2);
                const existingEnd = addDays(existingReturn, 2);

                return (
                    requestedStart <= existingEnd &&
                    requestedEnd >= existingStart
                );
            });

            if (conflict) {
                alert(
                    "Cannot restore this reservation. The dress has another Pending or Confirmed reservation within the required 2-day buffer."
                );
                return;
            }
        }

        // Restore the original document with its original ID
        const restoreResponse = await fetch(originalURL, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                fields: originalFields
            })
        });

        if (!restoreResponse.ok) {
            throw new Error(
                `Unable to restore reservation: ${await restoreResponse.text()}`
            );
        }

        // Keep the archive record and mark it as restored
        const restoredAt = new Date().toISOString();

        const historyResponse = await fetch(
            `${archiveURL}&updateMask.fieldPaths=archiveStatus&updateMask.fieldPaths=restoredAt&updateMask.fieldPaths=restoredBy`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    fields: {
                        archiveStatus: {
                            stringValue: "Restored"
                        },
                        restoredAt: {
                            timestampValue: restoredAt
                        },
                        restoredBy: {
                            stringValue: restoredBy
                        }
                    }
                })
            }
        );

        if (!historyResponse.ok) {
            throw new Error(
                "Reservation was restored, but its history status could not be updated. Please check Deleted History."
            );
        }

        alert("Reservation successfully restored.");

        await loadReservations();
        await loadDeletedReservations();

    } catch (error) {
        console.error("Restore reservation error:", error);
        alert(error.message || "Unable to restore reservation.");
    }
}

window.restoreDeletedReservation = restoreDeletedReservation;

async function deleteReservation(id) {
    const reservation = reservations.find(item => item.id === id);

    if (!reservation) {
        alert("Reservation record not found.");
        return;
    }

    const confirmed = confirm(
        `Are you sure you want to delete the reservation of ${reservation.customerName}?\n\nThe record will be moved to Deleted History and can be restored later.`
    );

    if (!confirmed) return;

    try {
        // Get the complete original Firestore document
        const originalResponse = await fetch(
            `${RESERVATIONS_URL}/${encodeURIComponent(id)}?key=${API_KEY}`
        );

        if (!originalResponse.ok) {
            throw new Error(
                `Unable to retrieve reservation: ${await originalResponse.text()}`
            );
        }

        const originalDocument = await originalResponse.json();

        const currentUser = firebase.auth().currentUser;
        const deletedBy = currentUser?.email || currentUser?.uid || "Admin";
        const deletedAt = new Date().toISOString();

        // Create archive record before deleting the original
        const archivePayload = {
            fields: {
                originalDocumentId: {
                    stringValue: id
                },
                originalFields: {
                    mapValue: {
                        fields: originalDocument.fields || {}
                    }
                },
                customerName: {
                    stringValue: reservation.customerName || ""
                },
                dressName: {
                    stringValue: reservation.dressName || ""
                },
                deletedAt: {
                    timestampValue: deletedAt
                },
                deletedBy: {
                    stringValue: deletedBy
                },
                archiveStatus: {
                    stringValue: "Deleted"
                }
            }
        };

        const archiveResponse = await fetch(
            `${DELETED_RESERVATIONS_URL}?key=${API_KEY}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(archivePayload)
            }
        );

        if (!archiveResponse.ok) {
            throw new Error(
                `Archive failed: ${await archiveResponse.text()}`
            );
        }

        const archiveDocument = await archiveResponse.json();

        // Delete original only after successful archiving
        const deleteResponse = await fetch(
            `${RESERVATIONS_URL}/${encodeURIComponent(id)}?key=${API_KEY}`,
            {
                method: "DELETE"
            }
        );

        if (!deleteResponse.ok) {
            // Mark archive record if original deletion failed
            const archivePath = archiveDocument.name;

            if (archivePath) {
                await fetch(
                    `https://firestore.googleapis.com/v1/${archivePath}?key=${API_KEY}&updateMask.fieldPaths=archiveStatus`,
                    {
                        method: "PATCH",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            fields: {
                                archiveStatus: {
                                    stringValue: "DeleteFailed"
                                }
                            }
                        })
                    }
                );
            }

            throw new Error(
                `The archive was saved, but the original reservation could not be deleted: ${await deleteResponse.text()}`
            );
        }

        alert("Reservation successfully moved to Deleted History.");

        // Close details modal and refresh records
        const detailsModal = document.getElementById("reservationDetailsModal");
        detailsModal?.classList.remove("active");

        await loadReservations();

    } catch (error) {
        console.error("Delete reservation error:", error);
        alert(error.message || "Unable to delete reservation.");
    }
}

// Make function accessible to the inline Delete button
window.deleteReservation = deleteReservation;

function openDeletedReservationsModal() {
    const modal = document.getElementById("deletedReservationsModal");

    if (!modal) return;

    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");

    loadDeletedReservations();
}

function closeDeletedReservationsModal() {
    const modal = document.getElementById("deletedReservationsModal");

    if (!modal) return;

    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
}


function renderReservations() {
    const tableBody = document.getElementById("reservationsTableBody");
    if (!tableBody) return;

    const search = document
        .getElementById("reservationSearch")
        ?.value.toLowerCase() || "";

    const statusFilter = document
        .getElementById("reservationStatusFilter")
        ?.value || "";

    // ======================================
    // FORMAT DATE
    // ======================================

    function formatDateOnly(dateValue) {
        if (!dateValue) return "—";

        const datePart = String(dateValue).split("T")[0];
        const parts = datePart.split("-");

        if (parts.length !== 3) return datePart;

        const [year, month, day] = parts.map(Number);

        if (!year || !month || !day) return datePart;

        return new Date(year, month - 1, day).toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric"
        });
    }

    // ======================================
    // FILTER RESERVATIONS
    // ======================================

    const filtered = reservations.filter(reservation => {
        const matchesSearch =
            String(reservation.customerName || "").toLowerCase().includes(search) ||
            String(reservation.dressName || "").toLowerCase().includes(search) ||
            String(reservation.id || "").toLowerCase().includes(search) ||
            String(reservation.reservationId || "").toLowerCase().includes(search);

        const matchesStatus =
            !statusFilter || reservation.status === statusFilter;

        return matchesSearch && matchesStatus;
    });

    updateReservationCounts();

    // ======================================
    // EMPTY STATE
    // ======================================

    if (!filtered.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7">No reservations found.</td>
            </tr>
        `;
        return;
    }

    // ======================================
    // RENDER RESERVATION RECORDS
    // ======================================

    tableBody.innerHTML = filtered.map(reservation => {

        const status = String(reservation.status || "Pending")
            .toLowerCase()
            .trim();

        const statusClass = status.replace(/[^a-z0-9-]/g, "");

        return `
            <tr
                class="clickable-reservation-row"
                data-reservation-id="${escapeHTML(reservation.id)}"
                tabindex="0"
                title="Click to view reservation details"
            >

                <td>
                    ${escapeHTML(formatDateOnly(reservation.reservationDate))}
                </td>

                <td>
                    <div class="reservation-customer-cell">
                        <span class="reservation-reference-number">
                            REF. ${escapeHTML(reservation.reservationId || reservation.id)}
                        </span>

                        <strong>
                            ${escapeHTML(reservation.customerName || "—")}
                        </strong>
                    </div>
                </td>

                <td>
                    ${escapeHTML(reservation.dressName || "—")}
                </td>

                <td>
                    ${escapeHTML(formatDateOnly(reservation.pickupDate))}
                    -
                    ${escapeHTML(formatDateOnly(reservation.returnDate))}
                </td>

                <td>
                    ₱${Number(reservation.rentalPrice || 0).toLocaleString("en-PH")}
                </td>

                <td>
                    <span class="reservation-status-badge ${statusClass}">
                        ${escapeHTML(reservation.status || "—")}
                    </span>
                </td>

                <td>
                    <button type="button" class="reservation-view-btn">
                        View
                    </button>
                </td>

            </tr>
        `;
    }).join("");
}


renderReservations();

// Refresh reservation calendars if the modal is open
if (reservePickupCalendar && !reservePickupCalendar.hidden) {
    renderReservationCalendar("pickup");
}

if (reserveReturnCalendar && !reserveReturnCalendar.hidden) {
    renderReservationCalendar("return");
}


// Make the entire reservation row clickable
const reservationsTableBody =
    document.getElementById("reservationsTableBody");

if (reservationsTableBody) {

    reservationsTableBody.addEventListener("click", function (event) {
        const row = event.target.closest(".clickable-reservation-row");

        if (!row) return;

        const reservationId = row.dataset.reservationId;

        if (reservationId) {
            viewReservation(reservationId);
        }
    });

    // Allow keyboard users to open a reservation with Enter or Space
    reservationsTableBody.addEventListener("keydown", function (event) {
        const row = event.target.closest(".clickable-reservation-row");

        if (!row) return;

        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();

            const reservationId = row.dataset.reservationId;

            if (reservationId) {
                viewReservation(reservationId);
            }
        }
    });
}



function updateReservationCounts() {
    const setText = (id, value) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    };

    setText("reservationTotal", reservations.length);

    setText(
        "reservationPending",
        reservations.filter(r => r.status === "Pending").length
    );

    setText(
        "reservationConfirmed",
        reservations.filter(r => r.status === "Confirmed").length
    );

    setText(
        "reservationCompleted",
        reservations.filter(r => r.status === "Completed").length
    );
}



function viewReservation(id) {
    const reservation = reservations.find(r => r.id === id);
    if (!reservation) return;

    activeReservationId = id;

    const modal = document.getElementById("reservationDetailsModal");
    const content = document.getElementById("reservationDetailsContent");
    const reference = document.getElementById("reservationDetailsReference");

    if (!modal || !content) {
        alert("Reservation details modal was not found.");
        return;
    }

    if (reference) {
        reference.textContent = `Reference: ${reservation.reservationId || reservation.id}`;
    }

    const selectedDress = dresses.find(
        dress => dress.id === reservation.dressId
    );

    const dressImage = getSafeImageUrl(
        selectedDress?.photos?.[0]?.url ||
        selectedDress?.imageUrl ||
        ""
    );

    const statusClass = String(reservation.status || "Pending")
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "");

    content.innerHTML = `
        <div class="reservation-detail-layout">

            <div class="reservation-dress-panel">
                ${dressImage
            ? `<img
                            src="${escapeHTML(dressImage)}"
                            class="reservation-dress-image"
                            alt="${escapeHTML(reservation.dressName || "Reserved dress")}"
                        >`
            : `<div class="reservation-dress-placeholder">
                            No dress photo available
                        </div>`
        }

                <div class="reservation-dress-info">
                    <span class="reservation-detail-label">RESERVED DRESS</span>
                    <h3>${escapeHTML(reservation.dressName || "—")}</h3>
                    <p>
                        ${escapeHTML(reservation.dressSize || "—")}
                        ${reservation.dressColor
            ? ` · ${escapeHTML(reservation.dressColor)}`
            : ""}
                    </p>
                    <strong class="reservation-dress-price">
                        ₱${Number(reservation.rentalPrice || 0).toLocaleString("en-PH")}
                    </strong>
                </div>
            </div>

            <div class="reservation-detail-section">
                <h4>Customer Information</h4>
                <div class="reservation-info-grid">
                    <div>
                        <span>Customer Name</span>
                        <strong>${escapeHTML(reservation.customerName || "—")}</strong>
                    </div>
                    <div>
                        <span>Contact Number</span>
                        <strong>${escapeHTML(reservation.contact || "—")}</strong>
                    </div>
                    <div class="full">
                        <span>Email Address</span>
                        <strong>${escapeHTML(reservation.customerEmail || "—")}</strong>
                    </div>
                </div>
            </div>

            <div class="reservation-detail-section">
                <h4>Rental Schedule</h4>
                <div class="reservation-date-grid">
                    <div>
                        <span>Pickup Date</span>
                        <strong>${escapeHTML(reservation.pickupDate || "—")}</strong>
                    </div>
                    <div>
                        <span>Return Date</span>
                        <strong>${escapeHTML(reservation.returnDate || "—")}</strong>
                    </div>
                </div>
            </div>

            <div class="reservation-detail-section">
                <h4>Payment Information</h4>
                <div class="reservation-info-grid">
                    <div>
                        <span>Rental Price</span>
                        <strong>₱${Number(reservation.rentalPrice || 0).toLocaleString("en-PH")}</strong>
                    </div>
                    <div>
                        <span>Deposit</span>
                        <strong>₱${Number(reservation.deposit || 0).toLocaleString("en-PH")}</strong>
                    </div>
                    <div>
                        <span>Payment Status</span>
                        <strong>${escapeHTML(reservation.paymentStatus || "Unpaid")}</strong>
                    </div>
                    <div>
                        <span>Reservation Status</span>
                        <strong>
                            <span class="reservation-status-badge ${statusClass}">
                                ${escapeHTML(reservation.status || "Pending")}
                            </span>
                        </strong>
                    </div>
                    <div class="full">
                        <span>Notes</span>
                        <strong>${escapeHTML(reservation.notes || "None")}</strong>
                    </div>
                </div>
            </div>

        </div>

        ${reservation.status === "Pending"
            ? `
                <div class="reservation-admin-actions">
                    <button
                        type="button"
                        class="primary-btn"
                        onclick="updateReservationStatus('${escapeHTML(reservation.id)}', 'confirm')">
                        Confirm Reservation
                    </button>

                    <button
                        type="button"
                        class="secondary-btn"
                        onclick="updateReservationStatus('${escapeHTML(reservation.id)}', 'reject')">
                        Reject Reservation
                    </button>
                </div>
            `
            : reservation.status === "Confirmed"
                ? `
                    <div class="reservation-admin-actions">
                        <button
                            type="button"
                            class="primary-btn"
                            onclick="generateConfirmationCard('${escapeHTML(reservation.id)}')">
                            Generate Confirmation Card
                        </button>

                        <button
                            type="button"
                            class="secondary-btn"
                            onclick="updateReservationStatus('${escapeHTML(reservation.id)}', 'returned')">
                            Mark as Returned
                        </button>
                    </div>
                `
                : `
                    <p class="reservation-status-note">
                        This reservation is already ${escapeHTML(reservation.status)}.
                    </p>
                `
        }

        <div class="reservation-admin-actions">
            <button
                type="button"
                class="secondary-btn"
                onclick="deleteReservation('${escapeHTML(reservation.id)}')">
                Cancel Reservation
            </button>
        </div>
    `;

    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
}


function generateConfirmationCard(id) {
    const reservation = reservations.find(r => r.id === id);

    if (!reservation || reservation.status !== "Confirmed") {
        alert("Only confirmed reservations can generate a confirmation card.");
        return;
    }

    const setCardText = (elementId, value) => {
        const element = document.getElementById(elementId);
        if (element) element.textContent = value || "—";
    };

    const money = value =>
        `₱${Number(value || 0).toLocaleString("en-PH", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;

    setCardText("cardReference", reservation.reservationId || reservation.id);
    setCardText("cardCustomer", reservation.customerName);
    setCardText("cardContact", reservation.contact);
    setCardText("cardDress", reservation.dressName);
    // Display the reserved dress photo
    const cardDressImage = document.getElementById("cardDressImage");

    if (cardDressImage) {
        const selectedDress = dresses.find(
            dress => dress.id === reservation.dressId
        );

        const dressImage =
            selectedDress?.imageUrl ||
            selectedDress?.imageUrls?.[0]?.url ||
            "";

        if (dressImage) {
            cardDressImage.src = dressImage;
            cardDressImage.style.display = "block";
        } else {
            cardDressImage.removeAttribute("src");
            cardDressImage.style.display = "none";
        }
    }
    setCardText(
        "cardSizeColor",
        [reservation.dressSize, reservation.dressColor]
            .filter(Boolean)
            .join(" / ") || "—"
    );
    setCardText("cardPickup", reservation.pickupDate);
    setCardText("cardReturn", reservation.returnDate);
    setCardText("cardPrice", money(reservation.rentalPrice));
    setCardText("cardDeposit", money(reservation.deposit));
    setCardText("cardPaymentStatus", reservation.paymentStatus || "Unpaid");

    const modal = document.getElementById("confirmationCardModal");

    if (modal) {
        modal.classList.add("active");
        modal.setAttribute("aria-hidden", "false");
    }
}

function closeConfirmationCard() {
    const modal = document.getElementById("confirmationCardModal");

    if (!modal) return;

    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
}
function closeReservationDetails() {
    const modal = document.getElementById("reservationDetailsModal");

    if (!modal) return;

    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");

    activeReservationId = null;
}




async function updateReservationStatus(id, action) {
    const reservation = reservations.find(r => r.id === id);

    if (!reservation) {
        alert("Reservation not found.");
        return;
    }

    if (!["confirm", "reject", "returned"].includes(action)) {
        alert("Invalid reservation action.");
        return;
    }

    // ======================================
    // VALIDATE ACTION AND CURRENT STATUS
    // ======================================

    if (action === "returned" && reservation.status !== "Confirmed") {
        alert("Only confirmed reservations can be marked as returned.");
        return;
    }

    if (
        (action === "confirm" || action === "reject") &&
        reservation.status !== "Pending"
    ) {
        alert("Only pending reservations can be confirmed or rejected.");
        return;
    }

    // ======================================
    // CONFIRM ADMIN ACTION
    // ======================================

    if (action === "reject") {
        if (!confirm("Are you sure you want to reject this reservation?")) {
            return;
        }
    }

    if (action === "confirm") {
        if (!confirm(
            "Confirm this reservation? The selected dates will remain blocked."
        )) {
            return;
        }
    }

    if (action === "returned") {
        if (!confirm(
            "Mark this reservation as returned? This will complete the reservation."
        )) {
            return;
        }
    }

    try {
        const user = firebase.auth().currentUser;

        if (!user) {
            throw new Error("You are not signed in. Please log in again.");
        }

        const now = new Date().toISOString();
        const fields = {};

        // ======================================
        // REJECT RESERVATION
        // ======================================

        if (action === "reject") {
            fields.status = { stringValue: "Rejected" };
            fields.rejectedAt = { stringValue: now };
            fields.rejectedBy = { stringValue: user.uid };
            fields.updatedAt = { stringValue: now };
        }

        // ======================================
        // CONFIRM RESERVATION
        // ======================================

        if (action === "confirm") {
            const dressId = String(reservation.dressId || "").trim();
            const pickupDate = String(reservation.pickupDate || "").trim();
            const returnDate = String(reservation.returnDate || "").trim();

            if (!dressId || !pickupDate || !returnDate) {
                throw new Error(
                    "Reservation is missing its dress or rental dates."
                );
            }

            if (
                !/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) ||
                !/^\d{4}-\d{2}-\d{2}$/.test(returnDate) ||
                returnDate < pickupDate
            ) {
                throw new Error("Invalid reservation dates.");
            }

            // Add the two-day buffer
            const addDays = (dateString, days) => {
                const date = new Date(`${dateString}T00:00:00Z`);
                date.setUTCDate(date.getUTCDate() + days);
                return date.toISOString().slice(0, 10);
            };

            const requestedBlockedStart = addDays(pickupDate, -2);
            const requestedBlockedEnd = addDays(returnDate, 1);

            // FIND RESERVATIONS FOR THIS DRESS
            const queryResponse = await fetch(
                `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery?key=${API_KEY}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        structuredQuery: {
                            from: [
                                { collectionId: "reservations" }
                            ],
                            where: {
                                fieldFilter: {
                                    field: { fieldPath: "dressId" },
                                    op: "EQUAL",
                                    value: { stringValue: dressId }
                                }
                            }
                        }
                    })
                }
            );

            if (!queryResponse.ok) {
                throw new Error(
                    `Unable to check existing reservations. Firestore ${queryResponse.status}: ${await queryResponse.text()}`
                );
            }

            const responseText = await queryResponse.text();

            let queryResults;

            try {
                queryResults = JSON.parse(responseText);
            } catch (error) {
                console.error("Invalid Firestore response:", responseText);
                throw new Error("Firestore returned an invalid response.");
            }

            const getFirestoreValue = (fields, field) => {
                const value = fields?.[field];

                if (!value) return "";

                return value.stringValue ??
                    value.integerValue ??
                    value.doubleValue ??
                    value.booleanValue ??
                    value.timestampValue ??
                    "";
            };

            // CHECK DATE CONFLICTS
            const conflict = queryResults.some(result => {
                const doc = result.document;

                if (!doc) return false;

                const existingId = doc.name.split("/").pop();

                if (existingId === id) return false;

                const existingFields = doc.fields || {};

                const status = String(
                    getFirestoreValue(existingFields, "status") || "Pending"
                ).toLowerCase();

                if (status !== "pending" && status !== "confirmed") {
                    return false;
                }

                const existingPickup = String(
                    getFirestoreValue(existingFields, "pickupDate")
                );

                const existingReturn = String(
                    getFirestoreValue(existingFields, "returnDate")
                );

                if (
                    !/^\d{4}-\d{2}-\d{2}$/.test(existingPickup) ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(existingReturn) ||
                    existingReturn < existingPickup
                ) {
                    return false;
                }

                const existingBlockedStart = addDays(existingPickup, -2);
                const existingBlockedEnd = addDays(existingReturn, 1);

                return (
                    existingBlockedStart <= requestedBlockedEnd &&
                    existingBlockedEnd >= requestedBlockedStart
                );
            });

            if (conflict) {
                throw new Error(
                    "These dates conflict with another pending or confirmed reservation, including the required two-day buffer. This reservation cannot be confirmed."
                );
            }

            fields.status = { stringValue: "Confirmed" };
            fields.confirmedAt = { stringValue: now };
            fields.confirmedBy = { stringValue: user.uid };
            fields.updatedAt = { stringValue: now };
        }

        // ======================================
        // MARK RESERVATION AS RETURNED
        // ======================================

        if (action === "returned") {
            fields.status = { stringValue: "Completed" };
            fields.completedAt = { stringValue: now };
            fields.completedBy = { stringValue: user.uid };
            fields.updatedAt = { stringValue: now };

            // Calculate rental duration
            const pickupDate = String(reservation.pickupDate || "");
            const returnDate = String(reservation.returnDate || "");

            const pickup = new Date(`${pickupDate}T00:00:00Z`);
            const returned = new Date(`${returnDate}T00:00:00Z`);

            const rentalDays = Math.round(
                (returned - pickup) / (24 * 60 * 60 * 1000)
            );

            // Apply ₱50 discount only once for one-day rentals
            if (
                rentalDays === 1 &&
                reservation.oneDayDiscountApplied !== true
            ) {
                const originalPrice = Number(reservation.rentalPrice || 0);

                const discountedPrice = Math.max(
                    0,
                    originalPrice - 50
                );

                fields.rentalPrice = {
                    doubleValue: discountedPrice
                };

                fields.oneDayDiscountApplied = {
                    booleanValue: true
                };
            }
        }

        // ======================================
        // UPDATE FIRESTORE DOCUMENT
        // ======================================

        const updateMask = Object.keys(fields)
            .map(field =>
                `updateMask.fieldPaths=${encodeURIComponent(field)}`
            )
            .join("&");

        const updateResponse = await fetch(
            `${RESERVATIONS_URL}/${encodeURIComponent(id)}?key=${API_KEY}&${updateMask}`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ fields })
            }
        );

        if (!updateResponse.ok) {
            throw new Error(
                `Firestore ${updateResponse.status}: ${await updateResponse.text()}`
            );
        }

        // ======================================
        // SUCCESS MESSAGE
        // ======================================

        if (action === "confirm") {
            alert("Reservation successfully confirmed.");
        } else if (action === "reject") {
            alert("Reservation successfully rejected.");
        } else {
            alert(
                "Reservation successfully marked as returned and completed."
            );
        }

        await loadReservations();

        if (action === "confirm") {
            const updatedReservation = reservations.find(r => r.id === id);

            if (updatedReservation) {
                viewReservation(id);
            } else {
                closeReservationDetails();
            }
        } else {
            closeReservationDetails();
        }

    } catch (error) {
        console.error("Reservation update error:", error);
        alert(error.message || "Something went wrong.");
    }
}


// Close reservation details modal
document.querySelectorAll("[data-close-reservation-details]")
    .forEach(button => {
        button.addEventListener("click", closeReservationDetails);
    });


// =========================================
// CONFIRMATION CARD BUTTONS
// =========================================

// Close confirmation card modal
document.querySelectorAll("[data-close-confirmation-card]")
    .forEach(button => {
        button.addEventListener("click", closeConfirmationCard);
    });

// Download confirmation card as PNG
const downloadConfirmationCardButton =
    document.getElementById("downloadConfirmationCard");

if (downloadConfirmationCardButton) {
    downloadConfirmationCardButton.addEventListener("click", async () => {
        const card = document.getElementById("confirmationCard");

        if (!card || typeof html2canvas !== "function") {
            alert("Image export is unavailable. Please refresh the page and try again.");
            return;
        }

        try {
            downloadConfirmationCardButton.disabled = true;
            downloadConfirmationCardButton.textContent = "Preparing Image...";

            const canvas = await html2canvas(card, {
                scale: 3,
                backgroundColor: "#fbf7f2",
                useCORS: true
            });

            const reference =
                document.getElementById("cardReference")?.textContent || "reservation";

            const safeReference = reference.replace(/[^a-z0-9-_]/gi, "-");

            const link = document.createElement("a");
            link.download = `Malea-Confirmation-${safeReference}.png`;
            link.href = canvas.toDataURL("image/png");
            link.click();

        } catch (error) {
            console.error("Confirmation card export error:", error);
            alert("Unable to create the image. Please try again.");

        } finally {
            downloadConfirmationCardButton.disabled = false;
            downloadConfirmationCardButton.textContent = "Download Image";
        }
    });
}

// Print confirmation card
const printConfirmationCardButton =
    document.getElementById("printConfirmationCard");

if (printConfirmationCardButton) {
    printConfirmationCardButton.addEventListener("click", () => {
        window.print();
    });
}

// Expose functions used by inline buttons
window.viewReservation = viewReservation;
window.updateReservationStatus = updateReservationStatus;
window.generateConfirmationCard = generateConfirmationCard;

// ==========================================
// GLOBAL FUNCTIONS
// ==========================================

window.editDress = editDress;
window.closeDressModal = closeDressModal;
window.openAddDressModal = openAddDressModal;
window.showSection = showSection;


// ==========================================
// FIREBASE AUTHENTICATION
// ==========================================

const auth = firebase.auth();
const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");
const appShell = document.querySelector(".app-shell");
const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async function () {
        try {
            logoutButton.disabled = true;
            logoutButton.textContent = "Signing out...";

            await auth.signOut();

        } catch (error) {
            console.error("Logout error:", error);
            alert("Unable to log out. Please try again.");

            logoutButton.disabled = false;
            logoutButton.textContent = "Log Out";
        }
    });
}

if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        loginMessage.textContent = "";
        loginButton.disabled = true;
        loginButton.textContent = "Signing in...";

        try {
            await auth.signInWithEmailAndPassword(
                loginEmail.value.trim(),
                loginPassword.value
            );
            loginPassword.value = "";
        } catch (error) {
            console.error("Login error:", error);
            const messages = {
                "auth/invalid-email": "Please enter a valid email address.",
                "auth/user-not-found": "No account was found with that email.",
                "auth/wrong-password": "Incorrect email or password.",
                "auth/invalid-credential": "Incorrect email or password.",
                "auth/too-many-requests": "Too many attempts. Please try again later.",
                "auth/network-request-failed": "Network error. Check your connection."
            };
            loginMessage.textContent = messages[error.code] || "Unable to sign in. Please try again.";
        } finally {
            loginButton.disabled = false;
            loginButton.textContent = "Sign In";
        }
    });
}

auth.onAuthStateChanged(function (user) {
    if (user) {
        loginScreen.style.display = "none";
        appShell.style.display = "";
        loadLastImportHistory();
        loadDresses();
        loadReservations();
    } else {
        appShell.style.display = "none";
        loginScreen.style.display = "flex";
        if (loginForm) loginForm.reset();
        if (loginMessage) loginMessage.textContent = "";
    }
});