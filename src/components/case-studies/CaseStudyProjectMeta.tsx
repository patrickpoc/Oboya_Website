interface CaseStudyProjectMetaProps {
  clientLabel: string;
  client: string;
  industryLabel: string;
  industry: string;
  countryLabel: string;
  country: string;
  timelineLabel?: string;
  timeline?: string;
  metric?: string;
}

export function CaseStudyProjectMeta({
  clientLabel,
  client,
  industryLabel,
  industry,
  countryLabel,
  country,
  timelineLabel,
  timeline,
  metric,
}: CaseStudyProjectMetaProps) {
  const items = [
    { label: clientLabel, value: client },
    { label: industryLabel, value: industry },
    { label: countryLabel, value: country },
    { label: timelineLabel ?? "", value: timeline ?? "" },
  ].filter((item) => item.value);

  if (items.length === 0 && !metric) return null;

  const cols =
    items.length >= 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : items.length === 3
        ? "sm:grid-cols-3"
        : items.length === 2
          ? "sm:grid-cols-2"
          : "";

  return (
    <>
      {metric ? (
        <p className="mt-10 font-display text-[clamp(1.25rem,2.4vw,1.75rem)] font-semibold leading-snug text-oboya-green md:mt-12">
          {metric}
        </p>
      ) : null}
      {items.length > 0 ? (
        <dl
          className={`${metric ? "mt-6" : "mt-10 md:mt-12"} grid gap-6 sm:gap-10 ${cols}`}
        >
          {items.map((item) => (
            <div
              key={item.label}
              className="border-l border-oboya-green/60 pl-4 md:pl-5"
            >
              <dt className="font-body text-[0.9375rem] font-semibold text-oboya-blue-dark">
                {item.label}:
              </dt>
              <dd className="mt-1 font-body text-[0.9375rem] text-oboya-green">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
