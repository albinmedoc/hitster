use parking_lot::Mutex;
use std::{
    collections::HashMap,
    fs::{self, File, Metadata},
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::SystemTime,
};
use symphonia_bundle_mp3::{MpaDecoder, MpaReader};
use symphonia_core::{
    codecs::audio::{AudioDecoder, AudioDecoderOptions},
    formats::{FormatOptions, FormatReader},
    io::{MediaSource, MediaSourceStream},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct AudioStamp {
    len: u64,
    modified: SystemTime,
    #[cfg(unix)]
    identity_and_change_time: (u64, u64, i64, i64),
}

impl AudioStamp {
    fn from_metadata(metadata: &Metadata) -> Option<Self> {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;

        if !metadata.is_file() || metadata.len() == 0 {
            return None;
        }
        Some(Self {
            len: metadata.len(),
            modified: metadata.modified().ok()?,
            #[cfg(unix)]
            identity_and_change_time: (
                metadata.dev(),
                metadata.ino(),
                metadata.ctime(),
                metadata.ctime_nsec(),
            ),
        })
    }

    pub(super) fn read(path: &Path) -> Option<Self> {
        Self::from_metadata(&fs::metadata(path).ok()?)
    }

    pub(crate) fn matches(&self, metadata: &Metadata) -> bool {
        Self::from_metadata(metadata).as_ref() == Some(self)
    }
}

#[derive(Clone, Copy)]
struct SampleCount {
    frames: u64,
    rate: u32,
}

#[derive(Default)]
pub(super) struct AudioDurations {
    entries: Mutex<HashMap<PathBuf, (AudioStamp, Option<SampleCount>)>>,
    #[cfg(test)]
    pub(super) source: Option<TestSource>,
}

#[cfg(test)]
type TestSource = Box<dyn Fn(&Path, File) -> Box<dyn MediaSource> + Send + Sync>;

impl AudioDurations {
    pub(super) fn playable(&self, path: &Path, seconds: u8) -> Option<AudioStamp> {
        let stamp = AudioStamp::read(path)?;
        let cached = self.entries.lock().get(path).copied();
        let samples = if let Some((_, samples)) = cached.filter(|(old, _)| *old == stamp) {
            samples
        } else {
            let file = File::open(path).ok()?;
            if AudioStamp::from_metadata(&file.metadata().ok()?) != Some(stamp) {
                return None;
            }
            // Decode outside the cache lock; never trust a container's advertised duration.
            #[cfg(test)]
            let file: Box<dyn MediaSource> = match &self.source {
                Some(source) => source(path, file),
                None => Box::new(file),
            };
            let io_failed = AtomicBool::new(false);
            let samples = decode_mp3(Box::new(CheckedSource {
                file,
                len: stamp.len,
                io_failed: &io_failed,
            }));
            // The demuxer can turn a read error into EOF or invalid metadata. Only cache
            // results (including deterministic invalid audio) from a clean filesystem read.
            if io_failed.load(Ordering::Relaxed) || AudioStamp::read(path) != Some(stamp) {
                return None;
            }
            self.entries
                .lock()
                .insert(path.to_owned(), (stamp, samples));
            samples
        }?;
        (samples.frames >= u64::from(seconds) * u64::from(samples.rate)).then_some(stamp)
    }
}

struct CheckedSource<'a, F> {
    file: F,
    len: u64,
    io_failed: &'a AtomicBool,
}

impl<F: Read> Read for CheckedSource<'_, F> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.file.read(buf).inspect_err(|_| {
            self.io_failed.store(true, Ordering::Relaxed);
        })
    }
}

impl<F: Seek> Seek for CheckedSource<'_, F> {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.file.seek(pos).inspect_err(|_| {
            self.io_failed.store(true, Ordering::Relaxed);
        })
    }
}

impl<F: Read + Seek + Send + Sync> MediaSource for CheckedSource<'_, F> {
    fn is_seekable(&self) -> bool {
        true // The opened handle has already been checked to be a regular file.
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.len)
    }
}

fn decode_mp3(source: Box<dyn MediaSource + '_>) -> Option<SampleCount> {
    let source = MediaSourceStream::new(source, Default::default());
    let mut demuxer = MpaReader::try_new(source, FormatOptions::default()).ok()?;
    let track = demuxer.tracks().first()?;
    let codec = track.codec_params.as_ref()?.audio()?;
    let rate = codec.sample_rate.filter(|r| *r != 0)?;
    let trim = u64::from(track.delay.unwrap_or(0)) + u64::from(track.padding.unwrap_or(0));
    // With LAME/FFmpeg gapless metadata the exact frame count is known. In its absence the
    // demuxer may only estimate a duration, so don't use that estimate for validation.
    let expected = (track.delay.is_some() || track.padding.is_some())
        .then_some(track.num_frames)
        .flatten();
    // Count complete, decodable frames before subtracting encoder delay and padding. Doing
    // so also detects a truncated final frame even if only encoder padding was cut off.
    let mut options = AudioDecoderOptions::default();
    options.gapless = false;
    let mut decoder = MpaDecoder::try_new(codec, &options).ok()?;
    let mut frames = 0_u64;
    while let Some(packet) = demuxer.next_packet().ok()? {
        frames = frames.checked_add(decoder.decode(&packet).ok()?.frames() as u64)?;
    }
    let frames = frames.checked_sub(trim)?;
    (frames > 0 && expected.is_none_or(|value| value == frames))
        .then_some(SampleCount { frames, rate })
}
