
document.addEventListener('DOMContentLoaded', async () => {

    const button = document.getElementById("startMigration");
    const message = document.getElementById("uploadStatus");
    const errorsList = document.getElementById("errors");


    // Check authentication

    const {
        data: { session },
        error
    } = await supabaseClient.auth.getSession();

    if (error || !session) {
        window.location.href = "../index.html";
        return;
    }


    // Generate optimized JPEG images

    async function createOptimizedImage(file, maxDimension, quality) {

        const bitmap = await createImageBitmap(file);

        const scale = Math.min(
            1,
            maxDimension / Math.max(bitmap.width, bitmap.height)
        );

        const width = Math.round(bitmap.width * scale);
        const height = Math.round(bitmap.height * scale);

        const canvas = document.createElement("canvas");

        canvas.width = width;
        canvas.height = height;

        const context = canvas.getContext("2d");

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";

        context.drawImage(bitmap, 0, 0, width, height);

        bitmap.close();

        const blob = await new Promise((resolve, reject) => {

            canvas.toBlob(result => {

                if (!result) {
                    reject(new Error("Image optimization failed."));
                    return;
                }

                resolve(result);

            }, "image/jpeg", quality);

        });

        if (blob.type !== "image/jpeg") {
            throw new Error("Your browser could not generate JPEG images.");
        }

        return blob;

    }


    // Generate filenames from original paths

    function getOptimizedPaths(imagePath) {

        const slashIndex = imagePath.lastIndexOf("/");

        const directory = slashIndex >= 0
            ? imagePath.slice(0, slashIndex + 1)
            : "";

        const filename = imagePath.slice(slashIndex + 1);

        const extensionIndex = filename.lastIndexOf(".");

        const nameWithoutExtension = extensionIndex > 0
            ? filename.slice(0, extensionIndex)
            : filename;

        const baseName = `${directory}${nameWithoutExtension}`;

        return {
            thumbnailPath: `${baseName}-thumbnail.jpeg`,
            lightboxPath: `${baseName}-lightbox.jpeg`
        };

    }


    // Process existing images

    button.addEventListener("click", async () => {

        const confirmed = confirm(
            "This will generate optimized versions for existing gallery images.\n\n" +
            "Original images will remain untouched.\n\n" +
            "Continue?"
        );

        if (!confirmed) return;

        button.disabled = true;

        message.textContent = "Finding images that need optimization...";

        errorsList.innerHTML = "";

        let successful = 0;
        let failed = 0;
        let processed = 0;

        try {

            const { data: images, error: fetchError } =
                await supabaseClient
                    .from("gallery")
                    .select("id, image_path, thumbnail_path, lightbox_path")
                    .is("thumbnail_path", null)
                    .is("lightbox_path", null)
                    .order("created_at", { ascending: true });

            if (fetchError) throw fetchError;

            if (!images || images.length === 0) {

                message.textContent =
                    "No images need optimization. Everything is up to date.";

                return;

            }

            const total = images.length;

            message.textContent =
                `Found ${total} images to optimize.\n\nStarting...`;


            // Process images one at a time

            for (const item of images) {

                try {

                    message.textContent =
                        `Processing image ${processed + 1} of ${total}...\n` +
                        `Successful: ${successful}\n` +
                        `Failed: ${failed}`;

                    // Download original image

                    const { data: original, error: downloadError } =
                        await supabaseClient.storage
                            .from("gallery")
                            .download(item.image_path);

                    if (downloadError) throw downloadError;


                    // Generate optimized filenames

                    const {
                        thumbnailPath,
                        lightboxPath
                    } = getOptimizedPaths(item.image_path);


                    // Generate thumbnail

                    const thumbnail = await createOptimizedImage(
                        original,
                        900,
                        0.95
                    );


                    // Generate lightbox image

                    const lightboxImage = await createOptimizedImage(
                        original,
                        1800,
                        0.96
                    );


                    // Upload thumbnail

                    const { error: thumbnailError } =
                        await supabaseClient.storage
                            .from("gallery")
                            .upload(thumbnailPath, thumbnail, {
                                contentType: "image/jpeg",
                                upsert: false
                            });

                    if (thumbnailError) throw thumbnailError;


                    // Upload lightbox image

                    const { error: lightboxError } =
                        await supabaseClient.storage
                            .from("gallery")
                            .upload(lightboxPath, lightboxImage, {
                                contentType: "image/jpeg",
                                upsert: false
                            });

                    if (lightboxError) throw lightboxError;


                    // Update existing database record

                    const { error: updateError } =
                        await supabaseClient
                            .from("gallery")
                            .update({
                                thumbnail_path: thumbnailPath,
                                lightbox_path: lightboxPath
                            })
                            .eq("id", item.id);

                    if (updateError) throw updateError;


                    successful++;

                } catch (error) {

                    failed++;

                    console.error(
                        `Failed to optimize image ${item.id}:`,
                        error
                    );

                    const listItem = document.createElement("li");

                    listItem.textContent =
                        `${item.image_path}: ${error.message}`;

                    errorsList.appendChild(listItem);

                }

                processed++;

                message.textContent =
                    `Processed ${processed} of ${total}\n` +
                    `Successful: ${successful}\n` +
                    `Failed: ${failed}`;

            }


            message.textContent +=
                `\n\nMigration finished!\n` +
                `Successfully optimized: ${successful}\n` +
                `Failed: ${failed}`;

        } catch (error) {

            console.error(error);

            message.textContent =
                `Migration could not be completed: ${error.message}`;

        } finally {

            button.disabled = false;

        }

    });

});
