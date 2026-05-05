/**
 * EffectComposer.js — Three.js r170 post-processing compositor
 * Self-contained: Pass, FullScreenQuad, ShaderPass, RenderPass, OutputPass
 * Adapted for local import from three.module.min.js
 *
 * ORDERING: dependencies are defined before consumers (no class hoisting).
 */
import {
    BufferGeometry,
    Clock,
    Color,
    Float32BufferAttribute,
    HalfFloatType,
    Mesh,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    UniformsUtils,
    Vector2,
    WebGLRenderTarget
} from './three.module.min.js';

// ── Pass base class ──────────────────────────────────────────────────────────

class Pass {
    constructor() {
        this.isPass = true;
        this.enabled = true;
        this.needsSwap = true;
        this.clear = false;
        this.renderToScreen = false;
    }
    setSize( /* width, height */ ) {}
    render( /* renderer, writeBuffer, readBuffer, deltaTime, maskActive */ ) {
        console.error( 'THREE.Pass: .render() must be implemented in derived pass.' );
    }
    dispose() {}
}

// ── FullScreenQuad ───────────────────────────────────────────────────────────

const _fsGeometry = new BufferGeometry();
_fsGeometry.setAttribute( 'position', new Float32BufferAttribute( [ -1, 3, 0, -1, -1, 0, 3, -1, 0 ], 3 ) );
_fsGeometry.setAttribute( 'uv', new Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );

const _fsCamera = new OrthographicCamera( -1, 1, 1, -1, 0, 1 );

class FullScreenQuad {
    constructor( material ) {
        this._mesh = new Mesh( _fsGeometry, material );
        // Each quad gets its own mini-scene so concurrent renders don't clash
        this._scene = new Scene();
        this._scene.add( this._mesh );
    }
    dispose() {
        // Don't dispose shared geometry
    }
    render( renderer ) {
        renderer.render( this._scene, _fsCamera );
    }
    get material() { return this._mesh.material; }
    set material( value ) { this._mesh.material = value; }
}

// ── CopyShader ───────────────────────────────────────────────────────────────

const CopyShader = {
    name: 'CopyShader',
    uniforms: {
        'tDiffuse': { value: null },
        'opacity': { value: 1.0 },
    },
    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = vec4( position, 1.0 );
        }
    `,
    fragmentShader: /* glsl */ `
        uniform float opacity;
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() {
            gl_FragColor = opacity * texture2D( tDiffuse, vUv );
        }
    `,
};

// ── ShaderPass ───────────────────────────────────────────────────────────────

class ShaderPass extends Pass {

    constructor( shader, textureID ) {
        super();
        this.textureID = ( textureID !== undefined ) ? textureID : 'tDiffuse';

        if ( shader instanceof ShaderMaterial ) {
            this.uniforms = shader.uniforms;
            this.material = shader;
        } else if ( shader ) {
            this.uniforms = UniformsUtils.clone( shader.uniforms );
            this.material = new ShaderMaterial( {
                name: ( shader.name !== undefined ) ? shader.name : 'unspecified',
                defines: Object.assign( {}, shader.defines ),
                uniforms: this.uniforms,
                vertexShader: shader.vertexShader,
                fragmentShader: shader.fragmentShader,
            } );
        }

        this.fsQuad = new FullScreenQuad( this.material );
    }

    render( renderer, writeBuffer, readBuffer ) {
        if ( this.uniforms[ this.textureID ] ) {
            this.uniforms[ this.textureID ].value = readBuffer.texture;
        }
        this.fsQuad.material = this.material;

        if ( this.renderToScreen ) {
            renderer.setRenderTarget( null );
            this.fsQuad.render( renderer );
        } else {
            renderer.setRenderTarget( writeBuffer );
            if ( this.clear ) renderer.clear();
            this.fsQuad.render( renderer );
        }
    }

    dispose() {
        this.material.dispose();
        this.fsQuad.dispose();
    }
}

// ── RenderPass ───────────────────────────────────────────────────────────────

class RenderPass extends Pass {

    constructor( scene, camera, overrideMaterial, clearColor, clearAlpha ) {
        super();
        this.scene = scene;
        this.camera = camera;
        this.overrideMaterial = overrideMaterial !== undefined ? overrideMaterial : null;
        this.clearColor = clearColor !== undefined ? clearColor : null;
        this.clearAlpha = clearAlpha !== undefined ? clearAlpha : null;
        this.clear = true;
        this.clearDepth = false;
        this.needsSwap = false;
        this._oldClearColor = new Color();
    }

    render( renderer, writeBuffer, readBuffer ) {
        const oldAutoClear = renderer.autoClear;
        renderer.autoClear = false;

        let oldClearAlpha, oldOverrideMaterial;

        if ( this.overrideMaterial !== null ) {
            oldOverrideMaterial = this.scene.overrideMaterial;
            this.scene.overrideMaterial = this.overrideMaterial;
        }

        if ( this.clearColor !== null ) {
            renderer.getClearColor( this._oldClearColor );
            renderer.setClearColor( this.clearColor, renderer.getClearAlpha() );
        }

        if ( this.clearAlpha !== null ) {
            oldClearAlpha = renderer.getClearAlpha();
            renderer.setClearAlpha( this.clearAlpha );
        }

        if ( this.clearDepth ) {
            renderer.clearDepth();
        }

        renderer.setRenderTarget( this.renderToScreen ? null : readBuffer );
        if ( this.clear ) renderer.clear( renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil );
        renderer.render( this.scene, this.camera );

        // Restore
        if ( this.clearColor !== null ) renderer.setClearColor( this._oldClearColor );
        if ( this.clearAlpha !== null ) renderer.setClearAlpha( oldClearAlpha );
        if ( this.overrideMaterial !== null ) this.scene.overrideMaterial = oldOverrideMaterial;

        renderer.autoClear = oldAutoClear;
    }
}

// ── OutputPass ───────────────────────────────────────────────────────────────
// Simplified output pass — just copies the buffer to screen.

class OutputPass extends Pass {

    constructor() {
        super();

        this.uniforms = {
            tDiffuse: { value: null },
        };

        // Use a regular ShaderMaterial (not RawShaderMaterial) so built-in
        // uniforms like projectionMatrix etc. are available if needed.
        this.material = new ShaderMaterial( {
            name: 'OutputShader',
            uniforms: this.uniforms,
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4( position, 1.0 );
                }
            `,
            fragmentShader: /* glsl */ `
                uniform sampler2D tDiffuse;
                varying vec2 vUv;
                void main() {
                    gl_FragColor = texture2D( tDiffuse, vUv );
                }
            `,
        } );

        this.fsQuad = new FullScreenQuad( this.material );
        this.needsSwap = false;
    }

    render( renderer, writeBuffer, readBuffer ) {
        this.uniforms.tDiffuse.value = readBuffer.texture;

        if ( this.renderToScreen ) {
            renderer.setRenderTarget( null );
            this.fsQuad.render( renderer );
        } else {
            renderer.setRenderTarget( writeBuffer );
            if ( this.clear ) renderer.clear();
            this.fsQuad.render( renderer );
        }
    }

    dispose() {
        this.material.dispose();
        this.fsQuad.dispose();
    }
}

// ── EffectComposer ───────────────────────────────────────────────────────────
// MUST be defined after ShaderPass and CopyShader (no class hoisting in JS).

class EffectComposer {

    constructor( renderer, renderTarget ) {
        this.renderer = renderer;
        this._pixelRatio = renderer.getPixelRatio();

        if ( renderTarget === undefined ) {
            const size = renderer.getSize( new Vector2() );
            this._width = size.x;
            this._height = size.y;
            renderTarget = new WebGLRenderTarget(
                this._width * this._pixelRatio,
                this._height * this._pixelRatio,
                { type: HalfFloatType }
            );
            renderTarget.texture.name = 'EffectComposer.rt1';
        } else {
            this._width = renderTarget.width;
            this._height = renderTarget.height;
        }

        this.renderTarget1 = renderTarget;
        this.renderTarget2 = renderTarget.clone();
        this.renderTarget2.texture.name = 'EffectComposer.rt2';

        this.writeBuffer = this.renderTarget1;
        this.readBuffer = this.renderTarget2;

        this.renderToScreen = true;
        this.passes = [];

        this.copyPass = new ShaderPass( CopyShader );
        this.clock = new Clock();
    }

    swapBuffers() {
        const tmp = this.readBuffer;
        this.readBuffer = this.writeBuffer;
        this.writeBuffer = tmp;
    }

    addPass( pass ) {
        this.passes.push( pass );
        pass.setSize( this._width * this._pixelRatio, this._height * this._pixelRatio );
    }

    insertPass( pass, index ) {
        this.passes.splice( index, 0, pass );
        pass.setSize( this._width * this._pixelRatio, this._height * this._pixelRatio );
    }

    removePass( pass ) {
        const index = this.passes.indexOf( pass );
        if ( index !== -1 ) this.passes.splice( index, 1 );
    }

    isLastEnabledPass( passIndex ) {
        for ( let i = passIndex + 1; i < this.passes.length; i++ ) {
            if ( this.passes[ i ].enabled ) return false;
        }
        return true;
    }

    render( deltaTime ) {
        if ( deltaTime === undefined ) deltaTime = this.clock.getDelta();

        const currentRenderTarget = this.renderer.getRenderTarget();
        let maskActive = false;

        for ( let i = 0, il = this.passes.length; i < il; i++ ) {
            const pass = this.passes[ i ];
            if ( pass.enabled === false ) continue;

            pass.renderToScreen = ( this.renderToScreen && this.isLastEnabledPass( i ) );
            pass.render( this.renderer, this.writeBuffer, this.readBuffer, deltaTime, maskActive );

            if ( pass.needsSwap ) this.swapBuffers();
        }

        this.renderer.setRenderTarget( currentRenderTarget );
    }

    reset( renderTarget ) {
        if ( renderTarget === undefined ) {
            const size = this.renderer.getSize( new Vector2() );
            this._pixelRatio = this.renderer.getPixelRatio();
            this._width = size.x;
            this._height = size.y;
            renderTarget = this.renderTarget1.clone();
            renderTarget.setSize( this._width * this._pixelRatio, this._height * this._pixelRatio );
        }
        this.renderTarget1.dispose();
        this.renderTarget2.dispose();
        this.renderTarget1 = renderTarget;
        this.renderTarget2 = renderTarget.clone();
        this.writeBuffer = this.renderTarget1;
        this.readBuffer = this.renderTarget2;
    }

    setSize( width, height ) {
        this._width = width;
        this._height = height;
        const effectiveWidth = this._width * this._pixelRatio;
        const effectiveHeight = this._height * this._pixelRatio;
        this.renderTarget1.setSize( effectiveWidth, effectiveHeight );
        this.renderTarget2.setSize( effectiveWidth, effectiveHeight );
        for ( let i = 0; i < this.passes.length; i++ ) {
            this.passes[ i ].setSize( effectiveWidth, effectiveHeight );
        }
    }

    setPixelRatio( pixelRatio ) {
        this._pixelRatio = pixelRatio;
        this.setSize( this._width, this._height );
    }

    dispose() {
        this.renderTarget1.dispose();
        this.renderTarget2.dispose();
        this.copyPass.dispose();
    }
}

export { EffectComposer, Pass, FullScreenQuad, ShaderPass, RenderPass, OutputPass, CopyShader };
