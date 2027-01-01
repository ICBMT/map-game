import Tracker from "@/components/Tracker";

export default async function TrackPage({ params }: { params: Promise<{ shareId: string }> }) {
  return <Tracker shareId={(await params).shareId} />;
}
