{
  identity: {
    traits: {
      email: if std.objectHas(std.extVar("claims"), "email") && std.extVar("claims").email != null then std.extVar("claims").email else (if std.objectHas(std.extVar("claims"), "mail") && std.extVar("claims").mail != null then std.extVar("claims").mail else ""),
      name: {
        first: if std.objectHas(std.extVar("claims"), "given_name") && std.extVar("claims").given_name != null then std.extVar("claims").given_name else (if std.objectHas(std.extVar("claims"), "name") && std.extVar("claims").name != null then std.extVar("claims").name else ""),
        last: if std.objectHas(std.extVar("claims"), "family_name") && std.extVar("claims").family_name != null then std.extVar("claims").family_name else "",
      },
      avatar_url: if std.objectHas(std.extVar("claims"), "avatar_url") && std.extVar("claims").avatar_url != null then std.extVar("claims").avatar_url else "",
    }
  }
}
