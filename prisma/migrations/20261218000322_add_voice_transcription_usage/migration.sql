-- CreateTable
CREATE TABLE "voice_transcription_usages" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_transcription_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voice_transcription_usages_userId_createdAt_idx" ON "voice_transcription_usages"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "voice_transcription_usages" ADD CONSTRAINT "voice_transcription_usages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
