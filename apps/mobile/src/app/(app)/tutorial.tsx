import { type Href, useRouter } from "expo-router";
import { Tutorial } from "@/components/tutorial";

/** "How FinCreador works" again, from Settings (14.0c). "Show me" leaves it for that screen. */
export default function TutorialScreen() {
  const router = useRouter();
  return (
    <Tutorial
      onClose={() => router.back()}
      onShowMe={(href: Href) => {
        router.back();
        router.push(href);
      }}
    />
  );
}
