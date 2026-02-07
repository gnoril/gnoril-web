{
  identity: {
    traits: {
      email: if std.objectHas(std.extVar("claims"), "email") && std.extVar("claims").email != null then std.extVar("claims").email else "",
      name: {
        first: if std.objectHas(std.extVar("claims"), "login") && std.extVar("claims").login != null then std.extVar("claims").login else "GitHub User",
        last: "",
      },
      avatar_url: if std.objectHas(std.extVar("claims"), "avatar_url") && std.extVar("claims").avatar_url != null then std.extVar("claims").avatar_url else "",
    }
  }
}
