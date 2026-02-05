{
  identity: {
    traits: {
      email: std.extVar("claims").email,
      name: {
        first: if std.objectHas(std.extVar("claims"), "given_name") && std.extVar("claims").given_name != null then std.extVar("claims").given_name else "",
        last: if std.objectHas(std.extVar("claims"), "family_name") && std.extVar("claims").family_name != null then std.extVar("claims").family_name else "",
      },
      avatar_url: if std.objectHas(std.extVar("claims"), "picture") && std.extVar("claims").picture != null then std.extVar("claims").picture else "",
    }
  }
}
