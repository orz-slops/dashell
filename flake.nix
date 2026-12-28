{
  description = "Dashell homelab dashboard";
  inputs.dev.url = "path:./.nix";
  inputs.nixpkgs.follows = "dev/nixpkgs";

  outputs = { dev, nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
    in
    {
      inherit (dev) devShells;
      packages = nixpkgs.lib.genAttrs systems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          tools = import ./.nix/common.nix { inherit pkgs; };
          buildGo = pkgs.buildGoModule.override { inherit (tools) go; };
        in
        {
          default = buildGo {
            pname = "dashell";
            version = "0.1.0";
            src = pkgs.lib.fileset.toSource {
              root = ./.;
              fileset = pkgs.lib.fileset.unions [ ./go.mod ./main.go ./main_test.go ./services.json ];
            };
            vendorHash = null;
            env.CGO_ENABLED = 0;
            meta.mainProgram = "dashell";
          };
        });
    };
}
