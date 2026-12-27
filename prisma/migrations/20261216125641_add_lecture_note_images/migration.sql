-- CreateTable
CREATE TABLE "lecture_note_images" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "imageData" BYTEA NOT NULL,
    "storageKey" TEXT,
    "extractedText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lecture_note_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lecture_note_images_userId_createdAt_idx" ON "lecture_note_images"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "lecture_note_images" ADD CONSTRAINT "lecture_note_images_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
