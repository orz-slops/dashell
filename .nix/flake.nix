{
  description = "Dashell development tools";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
    in
    {
      devShells = nixpkgs.lib.genAttrs systems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          tools = import ./common.nix { inherit pkgs; };
        in
        {
          default = pkgs.mkShell {
            packages = builtins.attrValues tools ++ [ pkgs.gopls pkgs.nixfmt pkgs.ko pkgs.actionlint ];
          };
        });
    };
}
