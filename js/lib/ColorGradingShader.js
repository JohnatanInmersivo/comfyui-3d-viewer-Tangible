/**
 * ColorGradingShader.js — Uber post-processing shader for 3D Viewer Pro
 *
 * All color grading effects in a single shader pass for maximum performance.
 * Each effect can be individually enabled/disabled via uniforms.
 *
 * NOTE: Three.js does NOT apply tone mapping when rendering to render targets
 * (which EffectComposer uses), so tone mapping + exposure are handled here.
 *
 * Effects included:
 *  - Tone Mapping (ACES Filmic, AgX-approx, Reinhard, Cineon, Linear)
 *  - Exposure
 *  - Brightness / Contrast / Saturation (BCS)
 *  - Sharpen (Unsharp Mask)
 *  - Chromatic Aberration
 *  - Color Balance (Shadows / Midtones / Highlights)
 *  - Lift / Gamma / Gain (cinema-style 3-way color)
 *  - Curves (LUT-based, per-channel via DataTexture)
 */
import {
    Color,
    DataTexture,
    HalfFloatType,
    LinearFilter,
    LuminanceFormat,
    MeshBasicMaterial,
    RGBAFormat,
    ShaderMaterial,
    UnsignedByteType,
    Vector2,
    Vector3,
    WebGLRenderTarget
} from './three.module.min.js';

import { Pass, FullScreenQuad } from './EffectComposer.js';

// ═══════════════════════════════════════════════════════════════════════════════
//  Color Grading uber-shader (all effects in one fragment shader)
// ═══════════════════════════════════════════════════════════════════════════════

const ColorGradingShader = {

    name: 'ColorGradingShader',

    uniforms: {
        'tDiffuse':             { value: null },
        'resolution':           { value: null }, // vec2(width, height)

        // Tone mapping (applied first, in linear space)
        'toneMappingType':      { value: 4 },   // 0=None,1=Linear,2=Reinhard,3=Cineon,4=ACES,5=AgX
        'exposure':             { value: 1.0 },

        // BCS
        'brightness':           { value: 1.0 },
        'contrast':             { value: 1.0 },
        'saturation':           { value: 1.0 },

        // Sharpen
        'sharpenIntensity':     { value: 0.0 },

        // Chromatic Aberration
        'chromaticAberration':  { value: 0.0 },

        // Color Balance
        'shadowsBalance':       { value: null },
        'midtonesBalance':      { value: null },
        'highlightsBalance':    { value: null },

        // Lift / Gamma / Gain
        'lift':                 { value: null },
        'gamma':                { value: null },
        'gain':                 { value: null },

        // Curves (LUT-based)
        'tCurvesLUT':           { value: null },  // 256×1 RGBA DataTexture
        'curvesEnabled':        { value: 0.0 },   // 0 = bypass, 1 = apply
    },

    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = vec4( position, 1.0 );
        }
    `,

    fragmentShader: /* glsl */ `
        precision highp float;

        uniform sampler2D tDiffuse;
        uniform vec2 resolution;

        uniform int toneMappingType;
        uniform float exposure;

        uniform float brightness;
        uniform float contrast;
        uniform float saturation;

        uniform float sharpenIntensity;
        uniform float chromaticAberration;

        uniform vec3 shadowsBalance;
        uniform vec3 midtonesBalance;
        uniform vec3 highlightsBalance;

        uniform vec3 lift;
        uniform vec3 gamma;
        uniform vec3 gain;

        uniform sampler2D tCurvesLUT;
        uniform float curvesEnabled;

        varying vec2 vUv;

        float cgLuma( vec3 c ) {
            return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        }

        // ── Tone mapping operators ──────────────────────────────────
        vec3 LinearToneMapping( vec3 color, float exp ) {
            return clamp( exp * color, 0.0, 1.0 );
        }

        vec3 ReinhardToneMapping( vec3 color, float exp ) {
            color *= exp;
            return clamp( color / ( vec3(1.0) + color ), 0.0, 1.0 );
        }

        // Optimistic Cineon
        vec3 CineonToneMapping( vec3 color, float exp ) {
            color *= exp;
            color = max( vec3(0.0), color - 0.004 );
            return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3(2.2) );
        }

        // ACES Filmic (Narkowicz fit)
        vec3 ACESFilmicToneMapping( vec3 color, float exp ) {
            color *= exp;
            // ACES input matrix (sRGB → ACES)
            const mat3 ACESInputMat = mat3(
                0.59719, 0.07600, 0.02840,
                0.35458, 0.90834, 0.13383,
                0.04823, 0.01566, 0.83777
            );
            // ACES output matrix (ACES → sRGB)
            const mat3 ACESOutputMat = mat3(
                 1.60475, -0.10208, -0.00327,
                -0.53108,  1.10813, -0.07276,
                -0.07367, -0.00605,  1.07602
            );
            color = ACESInputMat * color;
            // RRT + ODT fit
            vec3 a = color * ( color + 0.0245786 ) - 0.000090537;
            vec3 b = color * ( 0.983729 * color + 0.4329510 ) + 0.238081;
            color = a / b;
            color = ACESOutputMat * color;
            return clamp( color, 0.0, 1.0 );
        }

        // AgX approximation
        vec3 AgXToneMapping( vec3 color, float exp ) {
            color *= exp;
            // Simple AgX approximation via modified Reinhard
            color = color / ( color + 0.155 ) * 1.019;
            return clamp( color, 0.0, 1.0 );
        }

        vec3 applyToneMapping( vec3 color ) {
            if ( toneMappingType == 0 ) return clamp( color, 0.0, 1.0 ); // None
            if ( toneMappingType == 1 ) return LinearToneMapping( color, exposure );
            if ( toneMappingType == 2 ) return ReinhardToneMapping( color, exposure );
            if ( toneMappingType == 3 ) return CineonToneMapping( color, exposure );
            if ( toneMappingType == 4 ) return ACESFilmicToneMapping( color, exposure );
            if ( toneMappingType == 5 ) return AgXToneMapping( color, exposure );
            return clamp( exposure * color, 0.0, 1.0 );
        }

        // Linear → sRGB
        vec3 linearToSRGB( vec3 color ) {
            vec3 lo = color * 12.92;
            vec3 hi = 1.055 * pow( color, vec3(1.0/2.4) ) - 0.055;
            return mix( lo, hi, step( vec3(0.0031308), color ) );
        }

        void main() {
            vec2 uv = vUv;
            vec3 color;

            // Sample source (preserve alpha for CSS background transparency)
            vec4 texSample = texture2D( tDiffuse, uv );
            float srcAlpha = texSample.a;

            // Chromatic Aberration
            if ( chromaticAberration > 0.0001 ) {
                vec2 dir = uv - 0.5;
                float dist = length( dir );
                vec2 offset = dir * dist * chromaticAberration;
                color.r = texture2D( tDiffuse, uv + offset ).r;
                color.g = texSample.g;
                color.b = texture2D( tDiffuse, uv - offset ).b;
            } else {
                color = texSample.rgb;
            }

            // Sharpen (Unsharp Mask)
            if ( sharpenIntensity > 0.001 && resolution.x > 0.0 ) {
                vec2 texel = 1.0 / resolution;
                vec3 n  = texture2D( tDiffuse, uv + vec2( 0.0,  texel.y ) ).rgb;
                vec3 s  = texture2D( tDiffuse, uv + vec2( 0.0, -texel.y ) ).rgb;
                vec3 e  = texture2D( tDiffuse, uv + vec2(  texel.x, 0.0 ) ).rgb;
                vec3 w  = texture2D( tDiffuse, uv + vec2( -texel.x, 0.0 ) ).rgb;
                vec3 blur = ( n + s + e + w ) * 0.25;
                color += ( color - blur ) * sharpenIntensity;
            }

            // ── Tone Mapping + Exposure (in linear space) ──
            color = applyToneMapping( color );

            // ── Linear → sRGB conversion ──
            color = linearToSRGB( color );

            // Brightness
            color *= brightness;

            // Contrast
            color = ( color - 0.5 ) * contrast + 0.5;

            // Saturation
            float lum = cgLuma( color );
            color = mix( vec3( lum ), color, saturation );

            // Color Balance
            {
                float l = cgLuma( clamp( color, 0.0, 1.0 ) );
                float wShadow   = 1.0 - smoothstep( 0.0, 0.5, l );
                float wHighlight = smoothstep( 0.5, 1.0, l );
                float wMid       = 1.0 - wShadow - wHighlight;
                color += shadowsBalance    * wShadow;
                color += midtonesBalance   * wMid;
                color += highlightsBalance * wHighlight;
            }

            // Lift / Gamma / Gain
            color = gain * ( color + lift );
            color = pow( max( color, vec3(0.0) ), 1.0 / max( gamma, vec3(0.001) ) );

            // Curves (LUT-based)
            if ( curvesEnabled > 0.5 ) {
                // Sample the 256×1 RGBA LUT — R channel maps red, G maps green, B maps blue
                float cr = clamp( color.r, 0.0, 1.0 );
                float cg = clamp( color.g, 0.0, 1.0 );
                float cb = clamp( color.b, 0.0, 1.0 );
                color.r = texture2D( tCurvesLUT, vec2( cr, 0.5 ) ).r;
                color.g = texture2D( tCurvesLUT, vec2( cg, 0.5 ) ).g;
                color.b = texture2D( tCurvesLUT, vec2( cb, 0.5 ) ).b;
            }

            gl_FragColor = vec4( clamp( color, 0.0, 1.0 ), srcAlpha );
        }
    `,
};

// ═══════════════════════════════════════════════════════════════════════════════
//  UnrealBloomPass — progressive-downsample bloom
// ═══════════════════════════════════════════════════════════════════════════════

class UnrealBloomPass extends Pass {

    constructor( resolution, strength, radius, threshold ) {
        super();

        this.strength = ( strength !== undefined ) ? strength : 1;
        this.radius = radius;
        this.threshold = threshold;
        this.resolution = ( resolution !== undefined )
            ? new Vector2( resolution.x, resolution.y )
            : new Vector2( 256, 256 );

        this.clearColor = new Color( 0, 0, 0 );

        const rtParams = { type: HalfFloatType };

        this.renderTargetBright = new WebGLRenderTarget(
            this.resolution.x, this.resolution.y, rtParams
        );
        this.renderTargetBright.texture.name = 'UnrealBloomPass.bright';

        this.renderTargetsHorizontal = [];
        this.renderTargetsVertical = [];
        this.nMips = 5;

        let resx = Math.round( this.resolution.x / 2 );
        let resy = Math.round( this.resolution.y / 2 );

        for ( let i = 0; i < this.nMips; i++ ) {
            const rtH = new WebGLRenderTarget( resx, resy, rtParams );
            rtH.texture.name = 'UnrealBloomPass.h' + i;
            this.renderTargetsHorizontal.push( rtH );

            const rtV = new WebGLRenderTarget( resx, resy, rtParams );
            rtV.texture.name = 'UnrealBloomPass.v' + i;
            this.renderTargetsVertical.push( rtV );

            resx = Math.round( resx / 2 );
            resy = Math.round( resy / 2 );
        }

        // Luminance threshold material
        this.luminosityHighPassMaterial = new ShaderMaterial( {
            uniforms: {
                'tDiffuse':              { value: null },
                'luminosityThreshold':   { value: threshold },
                'smoothWidth':           { value: 0.01 },
                'defaultColor':          { value: new Color( 0x000000 ) },
                'defaultOpacity':        { value: 0.0 },
            },
            vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position,1.0); }`,
            fragmentShader: `
                uniform sampler2D tDiffuse;
                uniform vec3 defaultColor;
                uniform float defaultOpacity;
                uniform float luminosityThreshold;
                uniform float smoothWidth;
                varying vec2 vUv;
                void main() {
                    vec4 texel = texture2D( tDiffuse, vUv );
                    float lum = dot( texel.rgb, vec3( 0.299, 0.587, 0.114 ) );
                    float alpha = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, lum );
                    gl_FragColor = mix( vec4( defaultColor, defaultOpacity ), texel, alpha );
                }
            `,
        } );

        // Gaussian blur materials per mip level
        const kernelSizeArray = [ 3, 5, 7, 9, 11 ];
        this.separableBlurMaterials = [];
        for ( let i = 0; i < this.nMips; i++ ) {
            this.separableBlurMaterials.push( this._getSeperableBlurMaterial( kernelSizeArray[ i ] ) );
        }

        // Composite material
        this.compositeMaterial = this._getCompositeMaterial( this.nMips );
        for ( let i = 0; i < this.nMips; i++ ) {
            this.compositeMaterial.uniforms[ 'blurTexture' + ( i + 1 ) ].value =
                this.renderTargetsVertical[ i ].texture;
        }
        this.compositeMaterial.uniforms[ 'bloomStrength' ].value = this.strength;
        this.compositeMaterial.uniforms[ 'bloomRadius' ].value = 0.1;

        const bloomFactors = [ 1.0, 0.8, 0.6, 0.4, 0.2 ];
        this.compositeMaterial.uniforms[ 'bloomFactors' ].value = bloomFactors;
        this.bloomTintColors = [
            new Vector3(1,1,1), new Vector3(1,1,1), new Vector3(1,1,1),
            new Vector3(1,1,1), new Vector3(1,1,1)
        ];
        this.compositeMaterial.uniforms[ 'bloomTintColors' ].value = this.bloomTintColors;

        // Blend material (additive)
        this.blendMaterial = new ShaderMaterial( {
            uniforms: {
                'baseTexture':  { value: null },
                'bloomTexture': { value: this.renderTargetsVertical[ 0 ].texture },
            },
            vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,1.0);}`,
            fragmentShader: `
                uniform sampler2D baseTexture;
                uniform sampler2D bloomTexture;
                varying vec2 vUv;
                void main() {
                    gl_FragColor = texture2D( baseTexture, vUv ) + texture2D( bloomTexture, vUv );
                }
            `,
        } );

        this.enabled = true;
        this._oldClearColor = new Color();
        this.basic = new MeshBasicMaterial();
        this.fsQuad = new FullScreenQuad( null );
    }

    dispose() {
        for ( let i = 0; i < this.renderTargetsHorizontal.length; i++ ) {
            this.renderTargetsHorizontal[ i ].dispose();
        }
        for ( let i = 0; i < this.renderTargetsVertical.length; i++ ) {
            this.renderTargetsVertical[ i ].dispose();
        }
        this.renderTargetBright.dispose();
    }

    setSize( width, height ) {
        let resx = Math.round( width / 2 );
        let resy = Math.round( height / 2 );

        this.renderTargetBright.setSize( resx, resy );

        for ( let i = 0; i < this.nMips; i++ ) {
            this.renderTargetsHorizontal[ i ].setSize( resx, resy );
            this.renderTargetsVertical[ i ].setSize( resx, resy );
            this.separableBlurMaterials[ i ].uniforms[ 'invSize' ].value =
                new Vector2( 1.0 / resx, 1.0 / resy );
            resx = Math.round( resx / 2 );
            resy = Math.round( resy / 2 );
        }
    }

    render( renderer, writeBuffer, readBuffer ) {
        renderer.getClearColor( this._oldClearColor );
        const oldClearAlpha = renderer.getClearAlpha();
        const oldAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setClearColor( this.clearColor, 0 );

        // 1. Extract bright areas
        this.luminosityHighPassMaterial.uniforms[ 'tDiffuse' ].value = readBuffer.texture;
        this.luminosityHighPassMaterial.uniforms[ 'luminosityThreshold' ].value = this.threshold;
        this.fsQuad.material = this.luminosityHighPassMaterial;
        renderer.setRenderTarget( this.renderTargetBright );
        renderer.clear();
        this.fsQuad.render( renderer );

        // 2. Progressive blur
        let inputRT = this.renderTargetBright;
        for ( let i = 0; i < this.nMips; i++ ) {
            this.fsQuad.material = this.separableBlurMaterials[ i ];

            this.separableBlurMaterials[ i ].uniforms[ 'colorTexture' ].value = inputRT.texture;
            this.separableBlurMaterials[ i ].uniforms[ 'direction' ].value = new Vector2( 1.0, 0.0 );
            renderer.setRenderTarget( this.renderTargetsHorizontal[ i ] );
            renderer.clear();
            this.fsQuad.render( renderer );

            this.separableBlurMaterials[ i ].uniforms[ 'colorTexture' ].value =
                this.renderTargetsHorizontal[ i ].texture;
            this.separableBlurMaterials[ i ].uniforms[ 'direction' ].value = new Vector2( 0.0, 1.0 );
            renderer.setRenderTarget( this.renderTargetsVertical[ i ] );
            renderer.clear();
            this.fsQuad.render( renderer );

            inputRT = this.renderTargetsVertical[ i ];
        }

        // 3. Composite bloom mips
        this.fsQuad.material = this.compositeMaterial;
        this.compositeMaterial.uniforms[ 'bloomStrength' ].value = this.strength;
        this.compositeMaterial.uniforms[ 'bloomRadius' ].value = this.radius;
        renderer.setRenderTarget( this.renderTargetsHorizontal[ 0 ] );
        renderer.clear();
        this.fsQuad.render( renderer );

        // 4. Blend bloom + original
        this.fsQuad.material = this.blendMaterial;
        this.blendMaterial.uniforms[ 'baseTexture' ].value = readBuffer.texture;
        this.blendMaterial.uniforms[ 'bloomTexture' ].value = this.renderTargetsHorizontal[ 0 ].texture;

        if ( this.renderToScreen ) {
            renderer.setRenderTarget( null );
            this.fsQuad.render( renderer );
        } else {
            renderer.setRenderTarget( writeBuffer );
            renderer.clear();
            this.fsQuad.render( renderer );
        }

        renderer.setClearColor( this._oldClearColor, oldClearAlpha );
        renderer.autoClear = oldAutoClear;
    }

    _getSeperableBlurMaterial( kernelRadius ) {
        const coeffs = [];
        for ( let i = 0; i < kernelRadius; i++ ) {
            coeffs.push( 0.39894 * Math.exp( -0.5 * i * i / ( kernelRadius * kernelRadius ) ) / kernelRadius );
        }

        return new ShaderMaterial( {
            uniforms: {
                'colorTexture': { value: null },
                'invSize': { value: new Vector2( 0.5, 0.5 ) },
                'direction': { value: new Vector2( 0.5, 0.5 ) },
            },
            vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,1.0);}`,
            fragmentShader: `
                uniform sampler2D colorTexture;
                uniform vec2 invSize;
                uniform vec2 direction;
                varying vec2 vUv;
                void main() {
                    float coeffs[${kernelRadius}];
                    ${coeffs.map( (c, i) => `coeffs[${i}] = ${c.toFixed(10)};` ).join('\n                    ')}
                    vec4 color = vec4( 0.0 );
                    vec2 step_ = direction * invSize;
                    color += coeffs[0] * texture2D( colorTexture, vUv );
                    for ( int i = 1; i < ${kernelRadius}; i++ ) {
                        vec2 offset = step_ * float(i);
                        color += coeffs[i] * ( texture2D( colorTexture, vUv + offset ) + texture2D( colorTexture, vUv - offset ) );
                    }
                    gl_FragColor = color;
                }
            `,
        } );
    }

    _getCompositeMaterial( nMips ) {
        return new ShaderMaterial( {
            uniforms: {
                blurTexture1:    { value: null },
                blurTexture2:    { value: null },
                blurTexture3:    { value: null },
                blurTexture4:    { value: null },
                blurTexture5:    { value: null },
                bloomStrength:   { value: 1.0 },
                bloomFactors:    { value: null },
                bloomTintColors: { value: null },
                bloomRadius:     { value: 0.0 },
            },
            vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,1.0);}`,
            fragmentShader: `
                varying vec2 vUv;
                uniform sampler2D blurTexture1;
                uniform sampler2D blurTexture2;
                uniform sampler2D blurTexture3;
                uniform sampler2D blurTexture4;
                uniform sampler2D blurTexture5;
                uniform float bloomStrength;
                uniform float bloomRadius;
                uniform float bloomFactors[${nMips}];
                uniform vec3 bloomTintColors[${nMips}];

                float lerpBloomFactor( const in float factor ) {
                    float mirrorFactor = 1.2 - factor;
                    return mix( factor, mirrorFactor, bloomRadius );
                }

                void main() {
                    gl_FragColor = bloomStrength * (
                        lerpBloomFactor(bloomFactors[0]) * vec4(bloomTintColors[0],1.0) * texture2D(blurTexture1, vUv) +
                        lerpBloomFactor(bloomFactors[1]) * vec4(bloomTintColors[1],1.0) * texture2D(blurTexture2, vUv) +
                        lerpBloomFactor(bloomFactors[2]) * vec4(bloomTintColors[2],1.0) * texture2D(blurTexture3, vUv) +
                        lerpBloomFactor(bloomFactors[3]) * vec4(bloomTintColors[3],1.0) * texture2D(blurTexture4, vUv) +
                        lerpBloomFactor(bloomFactors[4]) * vec4(bloomTintColors[4],1.0) * texture2D(blurTexture5, vUv)
                    );
                }
            `,
        } );
    }
}

export { ColorGradingShader, UnrealBloomPass };
