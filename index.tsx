/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {GoogleGenAI, GeneratedImage, PersonGeneration, Modality} from '@google/genai';

const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

// -------------------- DOM ELEMENTS -----------------------------------------------------------
const promptForm = document.getElementById('prompt-form') as HTMLFormElement;
const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement;
const generateBtn = document.getElementById('generate-btn') as HTMLButtonElement;
const loader = document.getElementById('loader');
const imageGallery = document.getElementById('image-gallery');

// Generation controls
const aspectRatioSelect = document.getElementById('aspect-ratio-select') as HTMLSelectElement;
const numImagesSlider = document.getElementById('num-images-slider') as HTMLInputElement;
const numImagesValue = document.getElementById('num-images-value') as HTMLSpanElement;
const personGenerationSelect = document.getElementById('person-generation-select') as HTMLSelectElement;
const aspectRatioGroup = document.getElementById('aspect-ratio-group') as HTMLElement;
const numImagesGroup = document.getElementById('num-images-group') as HTMLElement;
const personGenerationGroup = document.getElementById('person-generation-group') as HTMLElement;
const preserveFaceGroup = document.getElementById('preserve-face-group') as HTMLElement;
const preserveFaceCheckbox = document.getElementById('preserve-face-checkbox') as HTMLInputElement;


// Image upload controls
const imageUploadInput = document.getElementById('image-upload-input') as HTMLInputElement;
const imageUploadContainer = document.getElementById('image-upload-container') as HTMLElement;
const imagePreview = document.getElementById('image-preview') as HTMLElement;
const previewImg = document.getElementById('preview-img') as HTMLImageElement;
const removeImageBtn = document.getElementById('remove-image-btn') as HTMLButtonElement;

// History controls
const historyBtn = document.getElementById('history-btn') as HTMLButtonElement;
const historySection = document.getElementById('history-section') as HTMLElement;
const historyGallery = document.getElementById('history-gallery');

// -------------------- STATE MANAGEMENT ----------------------------------------------------
let sourceImage: { data: string; mimeType: string; } | null = null;

// -------------------- HISTORY MANAGEMENT ----------------------------------------------------
const HISTORY_KEY = 'imagen-generation-history';
const MAX_HISTORY_ITEMS = 12;

interface HistoryItem {
    prompt: string;
    aspectRatio?: string;
    numImages?: number;
    personGenerationPolicy?: string;
    sourceImage?: string; // full data URL for edits
    preserveFace?: boolean; // for edits
    images: string[]; // Array of base64 data URLs
}

const getHistory = (): HistoryItem[] => {
    const historyJson = localStorage.getItem(HISTORY_KEY);
    return historyJson ? JSON.parse(historyJson) : [];
};

const addToHistory = (newItem: HistoryItem) => {
    const history = getHistory();
    const updatedHistory = [newItem, ...history].slice(0, MAX_HISTORY_ITEMS);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updatedHistory));
    renderHistory();
};

const renderHistory = () => {
    if (!historyGallery) return;
    historyGallery.innerHTML = '';
    const history = getHistory();

    if (history.length === 0) {
        historyGallery.innerHTML = '<p>No history yet. Generate or edit some images!</p>';
        return;
    }
    
    history.forEach(item => {
        const historyItemDiv = document.createElement('div');
        historyItemDiv.className = 'history-item';
        historyItemDiv.addEventListener('click', () => {
            promptInput.value = item.prompt;
            if (item.sourceImage) {
                // Restore an edit session
                previewImg.src = item.sourceImage;
                const [header, base64Data] = item.sourceImage.split(',');
                const mimeType = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
                sourceImage = { data: base64Data, mimeType };

                imagePreview.classList.remove('hidden');
                imageUploadContainer.classList.add('has-image');
                toggleEditMode(true);
                preserveFaceCheckbox.checked = item.preserveFace || false;
            } else {
                // Restore a generation session
                removeSourceImage();
                aspectRatioSelect.value = item.aspectRatio || '1:1';
                numImagesSlider.value = String(item.numImages || 4);
                numImagesValue.textContent = String(item.numImages || 4);
                personGenerationSelect.value = item.personGenerationPolicy || PersonGeneration.ALLOW_ADULT;
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        const promptEl = document.createElement('p');
        promptEl.className = 'history-item-prompt';
        promptEl.title = item.prompt;
        promptEl.textContent = item.prompt;
        historyItemDiv.appendChild(promptEl);
        
        if (item.sourceImage) {
            const sourceContainer = document.createElement('div');
            sourceContainer.className = 'history-item-source';
            const sourceLabel = document.createElement('span');
            sourceLabel.textContent = 'Source:';
            const sourceThumb = new Image();
            sourceThumb.src = item.sourceImage;
            sourceContainer.appendChild(sourceLabel);
            sourceContainer.appendChild(sourceThumb);
            historyItemDiv.appendChild(sourceContainer);
        }

        const imagesContainer = document.createElement('div');
        imagesContainer.className = 'history-item-images';
        item.images.slice(0, 4).forEach(imgSrc => { // show max 4 thumbnails
            const img = new Image();
            img.src = imgSrc;
            imagesContainer.appendChild(img);
        });

        historyItemDiv.appendChild(imagesContainer);
        historyGallery.appendChild(historyItemDiv);
    });
};

// -------------------- UI HELPER FUNCTIONS -----------------------------------------------

function setFormDisabled(disabled: boolean) {
    generateBtn.disabled = disabled;
    promptInput.disabled = disabled;
    imageUploadInput.disabled = disabled;
    preserveFaceCheckbox.disabled = disabled;
    // Generation controls are always disabled if the main form is,
    // but they are also disabled separately in edit mode.
    if (disabled) {
        aspectRatioSelect.disabled = true;
        numImagesSlider.disabled = true;
        personGenerationSelect.disabled = true;
    } else if (!sourceImage) { // Only re-enable if not in edit mode
        aspectRatioSelect.disabled = false;
        numImagesSlider.disabled = false;
        personGenerationSelect.disabled = false;
    }
}

function showLoader(show: boolean) {
    if (!loader) return;
    loader.classList.toggle('hidden', !show);
}

function displayImagesInGallery(imageSrcs: string[], prompt: string, seeds?: (number | undefined)[]) {
    if (!imageGallery) return;
    imageGallery.innerHTML = '';

    imageSrcs.forEach((src, index) => {
        const imageContainer = document.createElement('div');
        imageContainer.className = 'image-container';

        const seed = seeds?.[index];
        if (seed) {
            const metadataDiv = document.createElement('div');
            metadataDiv.className = 'image-metadata';
            metadataDiv.textContent = `Seed: ${seed}`;
            imageContainer.appendChild(metadataDiv);
        }

        const img = new Image();
        img.src = src;
        img.alt = `${prompt} - Image ${index + 1}`;
        
        const downloadLink = document.createElement('a');
        downloadLink.href = src;
        downloadLink.download = `generated-image-${Date.now()}-${index + 1}.jpeg`;
        downloadLink.className = 'download-btn';
        downloadLink.title = 'Download Image';
        downloadLink.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;

        imageContainer.appendChild(img);
        imageContainer.appendChild(downloadLink);
        imageGallery.appendChild(imageContainer);
    });
}

function toggleEditMode(isEditing: boolean) {
    const controlsToToggle = [aspectRatioGroup, numImagesGroup, personGenerationGroup];
    controlsToToggle.forEach(control => {
        control.classList.toggle('disabled', isEditing);
    });
    generateBtn.textContent = isEditing ? 'Edit Image' : 'Generate';
    preserveFaceGroup.classList.toggle('hidden', !isEditing);
    if (!isEditing) {
        preserveFaceCheckbox.checked = false; // Reset when not editing
    }
}

function handleFileSelect(event: Event) {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        previewImg.src = dataUrl;
        imagePreview.classList.remove('hidden');
        imageUploadContainer.classList.add('has-image');

        const [header, base64Data] = dataUrl.split(',');
        const mimeType = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
        
        sourceImage = { data: base64Data, mimeType: mimeType };
        toggleEditMode(true);
    };
    reader.readAsDataURL(file);
}

function removeSourceImage() {
    sourceImage = null;
    imageUploadInput.value = ''; // Clear the file input
    imagePreview.classList.add('hidden');
    previewImg.src = '#';
    imageUploadContainer.classList.remove('has-image');
    toggleEditMode(false);
}

// -------------------- API CALLS -----------------------------------------------------------

async function performImageEdit(prompt: string, image: { data: string; mimeType: string }, preserveFace?: boolean) {
    showLoader(true);
    setFormDisabled(true);
    if (imageGallery) imageGallery.innerHTML = '';

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image-preview',
            contents: {
                parts: [
                    { inlineData: { data: image.data, mimeType: image.mimeType } },
                    { text: prompt },
                ],
            },
            config: {
                responseModalities: [Modality.IMAGE, Modality.TEXT],
            },
        });
        
        const imageSrcs: string[] = [];
        if (response?.candidates?.[0]?.content?.parts) {
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    const src = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                    imageSrcs.push(src);
                }
            }
        }
        displayImagesInGallery(imageSrcs, prompt);

        if (imageSrcs.length > 0) {
            const sourceImageDataUrl = `data:${image.mimeType};base64,${image.data}`;
            addToHistory({ prompt: promptInput.value, sourceImage: sourceImageDataUrl, images: imageSrcs, preserveFace });
        }

    } catch (error) {
        console.error("Error editing image:", error);
        if (imageGallery) {
            imageGallery.innerHTML = `<p style="color: #ff6b6b;">Error: Could not edit image. Check the console for details.</p>`;
        }
    } finally {
        showLoader(false);
        setFormDisabled(false);
    }
}

async function generateImages(prompt: string, aspectRatio: string, numImages: number, personGenerationPolicy: PersonGeneration) {
    showLoader(true);
    setFormDisabled(true);
    if (imageGallery) imageGallery.innerHTML = '';

    try {
        const response = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt: prompt,
            config: {
                numberOfImages: numImages,
                aspectRatio: aspectRatio,
                personGeneration: personGenerationPolicy,
                outputMimeType: 'image/jpeg',
                includeRaiReason: true,
                // FIX: Removed invalid 'includeSeed' property as it does not exist in 'GenerateImagesConfig'.
            },
        });
        
        if (response?.generatedImages) {
            const imageSrcs: string[] = [];
            const seeds: (number | undefined)[] = [];
            response.generatedImages.forEach((generatedImage: GeneratedImage) => {
                if (generatedImage.image?.imageBytes) {
                    imageSrcs.push(`data:image/jpeg;base64,${generatedImage.image.imageBytes}`);
                    seeds.push(generatedImage['seed']);
                }
            });
            displayImagesInGallery(imageSrcs, prompt, seeds);
            
            if (imageSrcs.length > 0) {
                addToHistory({ prompt, aspectRatio, numImages, personGenerationPolicy, images: imageSrcs });
            }
        }
    } catch (error) {
        console.error("Error generating images:", error);
        if(imageGallery) {
            imageGallery.innerHTML = `<p style="color: #ff6b6b;">Error: Could not load images. Check the console for details.</p>`;
        }
    } finally {
        showLoader(false);
        setFormDisabled(false);
    }
}

// -------------------- MAIN EXECUTION -------------------------------------------------------

function main() {
    if (!promptForm || !historyBtn || !historySection || !numImagesSlider || !numImagesValue) return;

    promptForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const prompt = promptInput.value;
        if (!prompt) return;

        if (sourceImage) {
            const preserveFace = preserveFaceCheckbox.checked;
            let finalPrompt = prompt;

            if (preserveFace) {
                const preserveFacePromptPrefix = `a hyper-realistic portrait of the same character from the reference photo, the face must be preserved exactly with identical facial structure, eyes, nose, mouth, skin tone and hairline. High resolution, cinematic lighting, soft shadows, 8K detail, natural photographic style. The generated photo must preserve the character's face, true to the reference photo, without distortion or alteration. Only add details to the background, clothing, pose, or accessories if necessary, but the face must be identical. The character is `;
                finalPrompt = preserveFacePromptPrefix + prompt;
            }

            performImageEdit(finalPrompt, sourceImage, preserveFace);
        } else {
            const aspectRatio = aspectRatioSelect.value;
            const numImages = parseInt(numImagesSlider.value, 10);
            const personGenerationPolicy = personGenerationSelect.value as PersonGeneration;
            generateImages(prompt, aspectRatio, numImages, personGenerationPolicy);
        }
    });
    
    numImagesSlider.addEventListener('input', () => {
        numImagesValue.textContent = numImagesSlider.value;
    });

    historyBtn.addEventListener('click', () => {
        const isHidden = historySection.classList.toggle('hidden');
        historyBtn.textContent = isHidden ? 'View History' : 'Hide History';
    });

    imageUploadInput.addEventListener('change', handleFileSelect);
    removeImageBtn.addEventListener('click', removeSourceImage);

    promptInput.value = "A hyper-realistic 8k photograph of a majestic lion in the Serengeti, golden hour lighting, sharp focus on its eyes.";
    
    renderHistory();
}

main();