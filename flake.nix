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
          source = files: pkgs.lib.fileset.toSource {
            root = ./.;
            fileset = pkgs.lib.fileset.unions files;
          };
          manifests = [ ./package.json ./pnpm-lock.yaml ./pnpm-workspace.yaml ];
          frontend = pkgs.stdenvNoCC.mkDerivation {
            name = "dashell-web";
            src = source (manifests ++ [ ./web ./scripts ./vite.config.js ]);
            nativeBuildInputs = [ tools.node tools.pnpm pkgs.pnpmConfigHook ];
            pnpmDeps = pkgs.fetchPnpmDeps {
              pname = "dashell";
              src = source manifests;
              inherit (tools) pnpm;
              fetcherVersion = 5;
              hash = "sha256-jd/QnksJ/bevpr5SLfU96hqnh7aa55TexRayHqmFEKE=";
            };
            buildPhase = "pnpm build";
            installPhase = "cp -r dist $out";
          };
        in
        {
          inherit frontend;
          default = buildGo {
            pname = "dashell";
            version = "0.1.0";
            src = source [ ./go.mod ./main.go ./main_test.go ./icons.go ./icons_test.go ./services.json ];
            preBuild = "cp -r ${frontend} dist";
            vendorHash = null;
            env.CGO_ENABLED = 0;
            meta.mainProgram = "dashell";
          };
        });
    };
}
