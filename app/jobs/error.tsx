'use client';

export default function JobsError() {
  return (
    <section className="pt-36 px-4 text-center min-h-[70vh]">
      <h1 className="text-xl font-semibold text-white">We couldn’t load this job</h1>
      <p className="mt-3 mb-6 text-white/75">The service may be temporarily unavailable.</p>
      <button className="btn-lime py-2 px-6" onClick={() => window.location.reload()}>Try again</button>
    </section>
  );
}
