import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import type { StreamProfile } from "../lib/profiles";

const avatarGradients: Record<string, string> = {
  "avatar-blue": "from-sky-400 to-blue-700",
  "avatar-purple": "from-violet-400 to-purple-700",
  "avatar-coral": "from-orange-300 to-rose-600",
  "avatar-green": "from-emerald-300 to-green-700",
  "avatar-gold": "from-yellow-200 to-amber-600",
  "avatar-kids": "from-pink-300 to-fuchsia-700",
};

type ProfileAvatarProps = {
  profile: Pick<StreamProfile, "name" | "image" | "isKids">;
  /** Size and shape utilities, e.g. "size-12 rounded-full". */
  className?: string;
};

/** Profile picture: an uploaded image when there is one, otherwise a gradient with the initial. */
export function ProfileAvatar({ profile, className = "size-12 rounded-full" }: ProfileAvatarProps) {
  const isImage = profile.image.startsWith("data:") || profile.image.startsWith("http");
  return (
    <Avatar className={className}>
      {isImage && <AvatarImage src={profile.image} alt={`${profile.name} avatar`} />}
      <AvatarFallback
        className={`bg-gradient-to-br ${avatarGradients[profile.image] ?? avatarGradients["avatar-blue"]} rounded-[inherit] font-black text-white`}
      >
        {profile.isKids ? "★" : profile.name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
