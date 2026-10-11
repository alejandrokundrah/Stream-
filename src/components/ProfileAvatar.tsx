import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import type { StreamProfile } from "../lib/profiles";
import defaultCat from "../assets/avatars/cat-default.webp";
import anonymousCat from "../assets/avatars/cat-anonymous.webp";
import kidsAvatar from "../assets/avatars/kids.webp";

const avatarGradients: Record<string, string> = {
  "avatar-blue": "from-sky-400 to-blue-700",
  "avatar-purple": "from-violet-400 to-purple-700",
  "avatar-coral": "from-orange-300 to-rose-600",
  "avatar-green": "from-emerald-300 to-green-700",
  "avatar-gold": "from-yellow-200 to-amber-600",
  "avatar-kids": "from-pink-300 to-fuchsia-700",
};

/**
 * Built-in picture avatars. The glasses cat is the default; the sunglasses cat
 * is for anonymous use (no profile, or a profile without a name). The group
 * illustration is the Kids Mode avatar. "avatar-blue"
 * was the old default gradient, so existing profiles pick up the cat too.
 */
export const CAT_AVATARS: Record<string, string> = {
  "avatar-default": defaultCat,
  "avatar-blue": defaultCat,
  "avatar-anonymous": anonymousCat,
  "avatar-kids": kidsAvatar,
};

type ProfileAvatarProps = {
  /** Leave out for an anonymous (signed-out or unknown) user. */
  profile?: Pick<StreamProfile, "name" | "image" | "isKids"> | undefined;
  /** Size and shape utilities, e.g. "size-12 rounded-full". */
  className?: string;
};

/** Profile picture: a built-in cat, an uploaded image, or a gradient with the initial. */
export function ProfileAvatar({ profile, className = "size-12 rounded-full" }: ProfileAvatarProps) {
  const anonymous = !profile || !profile.name.trim();
  const key = anonymous ? "avatar-anonymous" : profile.image;
  const cat = CAT_AVATARS[key];
  const name = anonymous ? "Guest" : profile.name;

  if (cat) {
    return (
      <Avatar className={`${className} bg-white`}>
        <AvatarImage src={cat} alt={`${name} avatar`} className="object-cover" />
        <AvatarFallback className="rounded-[inherit] bg-white font-black text-primary">
          {name.slice(0, 1).toUpperCase()}
        </AvatarFallback>
      </Avatar>
    );
  }

  const isImage = key.startsWith("data:") || key.startsWith("http");
  return (
    <Avatar className={className}>
      {isImage && <AvatarImage src={key} alt={`${name} avatar`} />}
      <AvatarFallback
        className={`bg-gradient-to-br ${avatarGradients[key] ?? avatarGradients["avatar-blue"]} rounded-[inherit] font-black text-white`}
      >
        {profile?.isKids ? "★" : name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
