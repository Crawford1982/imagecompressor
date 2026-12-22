(function () {
    "use strict";

    const dropZone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("file-input");
    const editorArea = document.getElementById("editor-area");
    const imagePreview = document.getElementById("image-preview");
    const qualitySlider = document.getElementById("quality-slider");
    const qualityValue = document.getElementById("quality-value");
    const statOriginal = document.getElementById("stat-original");
    const statNew = document.getElementById("stat-new");
    const statSaved = document.getElementById("stat-saved");
    const formatButtons = document.getElementById("format-btns");
    const avifBadge = document.getElementById("avif-badge");
    const avifWarning = document.getElementById("avif-warning");
    const resetButton = document.getElementById("btn-reset");
    const downloadButton = document.getElementById("btn-download");

    if (
        !dropZone || !fileInput || !editorArea || !imagePreview ||
        !qualitySlider || !qualityValue || !statOriginal || !statNew ||
        !statSaved || !formatButtons || !resetButton || !downloadButton
    ) {
        return;
    }

    if (window.lucide && typeof window.lucide.createIcons === "function") {
        window.lucide.createIcons();
    }

    const PHONE_MAX = 20 * 1024 * 1024;
    const DESKTOP_MAX = 30 * 1024 * 1024;
    const ABSOLUTE_MAX = 50 * 1024 * 1024;
    const outputExtensions = {
        "image/jpeg": ".jpg",
        "image/webp": ".webp",
        "image/avif": ".avif"
    };

    let currentFile = null;
    let originalSize = 0;
    let compressedBlob = null;
    let sourceUrl = null;
    let previewUrl = null;
    const sourceImage = new Image();
    let compressionTimer = null;
    let selectedFormat = "image/jpeg";
    let avifSupported = false;

    let status = document.getElementById("tool-status");
    if (!status) {
        status = document.createElement("p");
        status.id = "tool-status";
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        status.className = "text-sm text-slate-600 mt-3";
        dropZone.insertAdjacentElement("afterend", status);
    }

    function setStatus(message, isError) {
        status.textContent = message || "";
        status.classList.toggle("text-red-700", Boolean(isError));
        status.classList.toggle("text-slate-600", !isError);
    }

    function formatBytes(bytes) {
        if (!bytes) return "0 Bytes";
        const units = ["Bytes", "KB", "MB", "GB"];
        const index = Math.min(
            Math.floor(Math.log(bytes) / Math.log(1024)),
            units.length - 1
        );
        return `${parseFloat((bytes / Math.pow(1024, index)).toFixed(2))} ${units[index]}`;
    }

    function isMobile() {
        return window.matchMedia("(max-width: 768px)").matches ||
            navigator.maxTouchPoints > 2;
    }

    function probeAvif() {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;

        canvas.toBlob(function (blob) {
            avifSupported = Boolean(blob && blob.type === "image/avif");
            const avifButton = document.getElementById("btn-avif");
            if (!avifButton) return;

            if (avifSupported) {
                if (avifBadge) {
                    avifBadge.textContent = "Supported in this browser";
                    avifBadge.classList.remove("hidden");
                }
                avifButton.removeAttribute("aria-disabled");
            } else {
                avifButton.setAttribute("aria-disabled", "true");
                avifButton.title = "This browser cannot export AVIF from canvas.";
            }
        }, "image/avif", 0.5);
    }

    function releaseSourceUrl() {
        if (sourceUrl) {
            URL.revokeObjectURL(sourceUrl);
            sourceUrl = null;
        }
    }

    function releasePreviewUrl() {
        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            previewUrl = null;
        }
    }

    function compressImage() {
        if (!currentFile || !sourceImage.naturalWidth) return;

        const canvas = document.createElement("canvas");
        canvas.width = sourceImage.naturalWidth;
        canvas.height = sourceImage.naturalHeight;

        const context = canvas.getContext("2d");
        if (!context) {
            setStatus("This browser could not prepare the image for compression.", true);
            return;
        }

        if (selectedFormat === "image/jpeg") {
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
        }
        // Always encode from the original decoded pixels, not the last preview.
        context.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);

        const requestedFormat = selectedFormat;
        const quality = Number(qualitySlider.value) / 100;
        setStatus("Compressing image…", false);

        try {
            canvas.toBlob(function (blob) {
                if (!blob) {
                    compressedBlob = null;
                    setStatus("The browser could not create the compressed image. Try another format.", true);
                    return;
                }

                // Canvas falls back to PNG for unsupported requested formats.
                // Do not offer a PNG blob with a misleading .jpg/.webp/.avif name.
                if (blob.type !== requestedFormat) {
                    compressedBlob = null;
                    setStatus(
                        `This browser could not export ${requestedFormat.replace("image/", "").toUpperCase()}. Choose JPG or WebP instead.`,
                        true
                    );
                    return;
                }

                compressedBlob = blob;
                statNew.textContent = formatBytes(blob.size);
                const savedPercent = Math.max(
                    0,
                    ((originalSize - blob.size) / originalSize) * 100
                );
                statSaved.textContent = `${savedPercent.toFixed(1)}%`;
                statSaved.className = savedPercent > 0
                    ? "text-sm font-bold text-emerald-600"
                    : "text-sm font-bold text-amber-600";

                releasePreviewUrl();
                previewUrl = URL.createObjectURL(blob);
                imagePreview.src = previewUrl;
                setStatus("Compression complete. Check the preview before downloading.", false);
            }, requestedFormat, quality);
        } catch (error) {
            compressedBlob = null;
            console.error("Image compression failed:", error);
            setStatus("Compression failed in this browser. Try a smaller image or another format.", true);
        }
    }

    function handleFile(file) {
        if (!file) return;

        const allowedType = /^(image\/jpeg|image\/png|image\/webp)$/i.test(file.type);
        const allowedExtension = /\.(jpe?g|png|webp)$/i.test(file.name || "");
        if (!allowedType && !allowedExtension) {
            setStatus("Please choose a JPG, PNG, or WebP image.", true);
            return;
        }

        const onPhone = isMobile();
        if (file.size > ABSOLUTE_MAX) {
            setStatus(`This image is too large. Maximum size is ${formatBytes(ABSOLUTE_MAX)}.`, true);
            return;
        }
        if (onPhone && file.size > PHONE_MAX) {
            setStatus(`On phones, the recommended maximum is ${formatBytes(PHONE_MAX)}.`, true);
            return;
        }
        if (!onPhone && file.size > DESKTOP_MAX) {
            const proceed = window.confirm(
                `This is a large file (${formatBytes(file.size)}). Your computer may slow down. Continue?`
            );
            if (!proceed) return;
        }

        releaseSourceUrl();
        releasePreviewUrl();
        currentFile = file;
        originalSize = file.size;
        compressedBlob = null;
        statOriginal.textContent = formatBytes(originalSize);
        statNew.textContent = "--";
        statSaved.textContent = "--";
        imagePreview.alt = `Preview of ${file.name || "selected image"}`;
        setStatus("Loading image…", false);

        sourceUrl = URL.createObjectURL(file);
        sourceImage.onload = function () {
            releaseSourceUrl();
            dropZone.classList.add("hidden");
            editorArea.classList.remove("hidden");
            compressImage();
        };
        sourceImage.onerror = function () {
            releaseSourceUrl();
            currentFile = null;
            setStatus("This image could not be opened. Try a JPG, PNG, or WebP file.", true);
        };
        sourceImage.src = sourceUrl;
    }

    function selectFile(file) {
        handleFile(file);
        // Allow the same file to be selected again after an error or reset.
        fileInput.value = "";
    }

    dropZone.addEventListener("click", function (event) {
        if (event.target !== fileInput) fileInput.click();
    });
    dropZone.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInput.click();
        }
    });
    fileInput.addEventListener("change", function () {
        if (this.files && this.files.length) selectFile(this.files[0]);
    });

    ["dragenter", "dragover", "dragleave", "drop"].forEach(function (eventName) {
        dropZone.addEventListener(eventName, function (event) {
            event.preventDefault();
            event.stopPropagation();
        });
    });
    ["dragenter", "dragover"].forEach(function (eventName) {
        dropZone.addEventListener(eventName, function () {
            dropZone.classList.add("border-blue-500", "bg-blue-50");
            dropZone.classList.remove("border-slate-300");
        });
    });
    ["dragleave", "drop"].forEach(function (eventName) {
        dropZone.addEventListener(eventName, function () {
            dropZone.classList.remove("border-blue-500", "bg-blue-50");
            dropZone.classList.add("border-slate-300");
        });
    });
    dropZone.addEventListener("drop", function (event) {
        const files = event.dataTransfer && event.dataTransfer.files;
        if (files && files.length) selectFile(files[0]);
    });

    formatButtons.addEventListener("click", function (event) {
        const button = event.target.closest(".format-btn");
        if (!button) return;

        const format = button.dataset.fmt;
        if (format === "image/avif" && !avifSupported) {
            if (avifWarning) {
                avifWarning.textContent = "AVIF export is not supported by this browser. Choose JPG or WebP.";
                avifWarning.classList.remove("hidden");
            }
            return;
        }

        if (avifWarning) avifWarning.classList.add("hidden");
        selectedFormat = format;
        formatButtons.querySelectorAll(".format-btn").forEach(function (item) {
            item.classList.remove("bg-blue-600", "text-white", "border-blue-600");
            item.classList.add("bg-white", "text-slate-600", "border-slate-300");
            item.setAttribute("aria-pressed", "false");
        });
        button.classList.remove("bg-white", "text-slate-600", "border-slate-300");
        button.classList.add("bg-blue-600", "text-white", "border-blue-600");
        button.setAttribute("aria-pressed", "true");

        if (currentFile) compressImage();
    });

    qualitySlider.addEventListener("input", function () {
        qualityValue.textContent = `${qualitySlider.value}%`;
        window.clearTimeout(compressionTimer);
        compressionTimer = window.setTimeout(compressImage, 120);
    });

    resetButton.addEventListener("click", function () {
        window.clearTimeout(compressionTimer);
        releaseSourceUrl();
        releasePreviewUrl();
        currentFile = null;
        compressedBlob = null;
        sourceImage.src = "";
        imagePreview.removeAttribute("src");
        imagePreview.alt = "Preview";
        statOriginal.textContent = "--";
        statNew.textContent = "--";
        statSaved.textContent = "--";
        qualitySlider.value = "80";
        qualityValue.textContent = "80%";
        editorArea.classList.add("hidden");
        dropZone.classList.remove("hidden");
        setStatus("", false);
    });

    downloadButton.addEventListener("click", function () {
        if (!compressedBlob || !currentFile) {
            setStatus("Wait for compression to finish before downloading.", true);
            return;
        }

        const extension = outputExtensions[compressedBlob.type];
        if (!extension) {
            setStatus("This browser returned an unsupported image format. Choose JPG or WebP.", true);
            return;
        }

        const originalName = currentFile.name || "image";
        const dot = originalName.lastIndexOf(".");
        const baseName = dot > 0 ? originalName.slice(0, dot) : originalName;
        const url = URL.createObjectURL(compressedBlob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${baseName}-compressed${extension}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1000);
    });

    probeAvif();
})();
